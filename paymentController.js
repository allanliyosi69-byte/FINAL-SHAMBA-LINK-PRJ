const db = require('../config/db');

const toPositiveInteger = (value) => {
    const number = Number(value);
    return Number.isInteger(number) && number > 0 ? number : null;
};

const normalizePhone = (phone) => {
    const digits = String(phone || '').replace(/\D/g, '');
    if (/^0[17]\d{8}$/.test(digits)) return `254${digits.slice(1)}`;
    if (/^[17]\d{8}$/.test(digits)) return `254${digits}`;
    if (/^254[17]\d{8}$/.test(digits)) return digits;
    return null;
};

const darajaTimestamp = () => {
    const now = new Date();
    const pad = (value) => String(value).padStart(2, '0');
    return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
};

const getDarajaConfig = () => ({
    consumerKey: process.env.MPESA_CONSUMER_KEY,
    consumerSecret: process.env.MPESA_CONSUMER_SECRET,
    shortCode: process.env.MPESA_SHORTCODE,
    passkey: process.env.MPESA_PASSKEY,
    callbackUrl: process.env.MPESA_CALLBACK_URL,
    environment: process.env.MPESA_ENVIRONMENT || 'sandbox'
});

const darajaBaseUrl = (environment) =>
    environment === 'production'
        ? 'https://api.safaricom.co.ke'
        : 'https://sandbox.safaricom.co.ke';

const initiateMpesaPayment = async (req, res) => {
    const orderId = toPositiveInteger(req.body.order_id);
    const phone = normalizePhone(req.body.phone);
    if (!orderId) return res.status(400).json({ message: 'A valid order ID is required.' });
    if (!phone) return res.status(400).json({ message: 'A valid Kenyan M-Pesa phone number is required.' });

    try {
        const [orders] = await db.query(
            `SELECT o.order_id, o.user_id, o.total_amount, p.payment_status
             FROM orders o
             LEFT JOIN payments p ON p.order_id = o.order_id
             WHERE o.order_id = ? LIMIT 1`,
            [orderId]
        );
        if (!orders.length) return res.status(404).json({ message: 'Order not found.' });
        if (req.user.role !== 'Admin' && orders[0].user_id !== req.user.user_id) {
            return res.status(404).json({ message: 'Order not found.' });
        }
        if (orders[0].payment_status === 'Paid') {
            return res.status(409).json({ message: 'This order has already been paid.' });
        }

        const config = getDarajaConfig();
        if (!config.consumerKey || !config.consumerSecret || !config.shortCode ||
            !config.passkey || !config.callbackUrl) {
            return res.status(503).json({
                message: 'M-Pesa Daraja credentials are not configured.',
                payment_status: 'Pending'
            });
        }

        const baseUrl = darajaBaseUrl(config.environment);
        const credentials = Buffer.from(`${config.consumerKey}:${config.consumerSecret}`).toString('base64');
        const tokenResponse = await fetch(`${baseUrl}/oauth/v1/generate?grant_type=client_credentials`, {
            headers: { Authorization: `Basic ${credentials}` }
        });
        const tokenData = await tokenResponse.json();
        if (!tokenResponse.ok || !tokenData.access_token) {
            throw new Error(tokenData.errorMessage || 'Could not authenticate with Daraja.');
        }

        const timestamp = darajaTimestamp();
        const password = Buffer.from(`${config.shortCode}${config.passkey}${timestamp}`).toString('base64');
        const amount = Math.ceil(Number(orders[0].total_amount));
        const stkResponse = await fetch(`${baseUrl}/mpesa/stkpush/v1/processrequest`, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${tokenData.access_token}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                BusinessShortCode: config.shortCode,
                Password: password,
                Timestamp: timestamp,
                TransactionType: 'CustomerPayBillOnline',
                Amount: amount,
                PartyA: phone,
                PartyB: config.shortCode,
                PhoneNumber: phone,
                CallBackURL: config.callbackUrl,
                AccountReference: `SKL-${orderId}`,
                TransactionDesc: `Shamba Kenya Link order ${orderId}`
            })
        });
        const stkData = await stkResponse.json();
        if (!stkResponse.ok || stkData.ResponseCode !== '0') {
            throw new Error(stkData.errorMessage || stkData.ResponseDescription || 'Daraja rejected the payment request.');
        }

        await db.query(
            `UPDATE payments
             SET transaction_reference = ?
             WHERE order_id = ?`,
            [stkData.CheckoutRequestID || stkData.MerchantRequestID, orderId]
        );

        res.status(202).json({
            message: 'M-Pesa payment prompt sent.',
            checkout_request_id: stkData.CheckoutRequestID,
            merchant_request_id: stkData.MerchantRequestID,
            payment_status: 'Pending'
        });
    } catch (error) {
        console.error('M-Pesa STK Push error:', error.message);
        res.status(502).json({ message: error.message || 'Could not start M-Pesa payment.' });
    }
};

const mpesaCallback = async (req, res) => {
    try {
        const callback = req.body && req.body.Body && req.body.Body.stkCallback;
        if (!callback) return res.status(400).json({ ResultCode: 1, ResultDesc: 'Invalid callback.' });

        const checkoutRequestId = callback.CheckoutRequestID;
        const resultCode = Number(callback.ResultCode);
        let receipt = null;

        if (resultCode === 0) {
            const metadata = callback.CallbackMetadata && callback.CallbackMetadata.Item
                ? callback.CallbackMetadata.Item
                : [];
            const receiptItem = metadata.find((item) => item.Name === 'MpesaReceiptNumber');
            if (receiptItem) receipt = String(receiptItem.Value);
        }

        const [payments] = await db.query(
            'SELECT payment_id, order_id FROM payments WHERE transaction_reference = ? LIMIT 1',
            [checkoutRequestId]
        );

        if (payments.length) {
            const payment = payments[0];
            const [existingStatus] = await db.query(
                'SELECT payment_status FROM payments WHERE payment_id = ? LIMIT 1',
                [payment.payment_id]
            );
            if (existingStatus.length && existingStatus[0].payment_status === 'Paid') {
                return res.status(200).json({
                    ResultCode: 0,
                    ResultDesc: 'Callback already processed.'
                });
            }
            await db.query(
                `UPDATE payments
                 SET payment_status = ?, transaction_reference = ?
                 WHERE payment_id = ?`,
                [
                    resultCode === 0 ? 'Paid' : 'Failed',
                    resultCode === 0 && receipt ? receipt : checkoutRequestId,
                    payments[0].payment_id
                ]
            );
        }

        res.status(200).json({
            ResultCode: 0,
            ResultDesc: 'Callback received.'
        });
    } catch (error) {
        console.error('M-Pesa callback error:', error.message);
        res.status(500).json({ ResultCode: 1, ResultDesc: 'Callback processing failed.' });
    }
};

const getMpesaStatus = async (req, res) => {
    const orderId = toPositiveInteger(req.params.orderId);
    if (!orderId) {
        return res.status(400).json({ message: 'A valid order ID is required.' });
    }

    try {
        const [orders] = await db.query(
            `SELECT o.order_id, o.user_id
             FROM orders o
             WHERE o.order_id = ?
             LIMIT 1`,
            [orderId]
        );
        if (!orders.length) {
            return res.status(404).json({ message: 'Order not found.' });
        }
        if (req.user.role !== 'Admin' && orders[0].user_id !== req.user.user_id) {
            return res.status(404).json({ message: 'Order not found.' });
        }

        const [payments] = await db.query(
            `SELECT payment_method, payment_status, amount, transaction_reference
             FROM payments
             WHERE order_id = ?
             LIMIT 1`,
            [orderId]
        );
        if (!payments.length) {
            return res.status(404).json({ message: 'Payment record not found.' });
        }

        const payment = payments[0];
        res.status(200).json({
            order_id: orderId,
            payment_method: payment.payment_method,
            payment_status: payment.payment_status,
            amount: payment.amount,
            transaction_reference: payment.payment_status === 'Paid'
                ? payment.transaction_reference
                : null
        });
    } catch (error) {
        console.error('M-Pesa status error:', error.message);
        res.status(500).json({ message: 'Could not load payment status.' });
    }
};

module.exports = {
    initiateMpesaPayment,
    mpesaCallback,
    getMpesaStatus
};
