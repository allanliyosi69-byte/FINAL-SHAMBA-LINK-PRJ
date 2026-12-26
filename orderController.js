const db = require('../config/db');

const toPositiveInteger = (value) => {
    const number = Number(value);
    return Number.isInteger(number) && number > 0 ? number : null;
};

const checkout = async (req, res) => {
    let connection;
    try {
        connection = await db.getConnection();
        const fullName = String(req.body.full_name || '').trim();
        const phone = String(req.body.phone || '').trim();
        const county = String(req.body.county || '').trim();
        const address = String(req.body.address || '').trim();
        const deliveryMethod = String(req.body.delivery_method || 'Standard').trim();
        const paymentMethod = String(req.body.payment_method || '').trim();
        const transactionReference = String(req.body.transaction_reference || '').trim();

        if (!fullName || !phone || !county || !address) {
            return res.status(400).json({
                message: 'Full name, phone, county and delivery address are required.'
            });
        }
        if (!['Standard', 'Express'].includes(deliveryMethod)) {
            return res.status(400).json({ message: 'Delivery method must be Standard or Express.' });
        }
        if (!['M-Pesa', 'Cash on Delivery', 'Card'].includes(paymentMethod)) {
            return res.status(400).json({
                message: 'Payment method must be M-Pesa, Cash on Delivery or Card.'
            });
        }

        await connection.beginTransaction();

        const [cartItems] = await connection.query(
            `SELECT c.product_id, c.quantity, p.product_name, p.price, p.quantity AS stock
             FROM cart c
             JOIN products p ON p.product_id = c.product_id
             WHERE c.user_id = ?
             FOR UPDATE`,
            [req.user.user_id]
        );

        if (!cartItems.length) {
            await connection.rollback();
            return res.status(400).json({ message: 'Your cart is empty.' });
        }

        for (const item of cartItems) {
            if (item.quantity > item.stock) {
                await connection.rollback();
                return res.status(409).json({
                    message: `Insufficient stock for ${item.product_name}.`
                });
            }
        }

        const totalAmount = cartItems.reduce(
            (sum, item) => sum + Number(item.price) * item.quantity,
            0
        );

        const [orderResult] = await connection.query(
            `INSERT INTO orders (user_id, total_amount, status)
             VALUES (?, ?, 'Pending')`,
            [req.user.user_id, totalAmount]
        );
        const orderId = orderResult.insertId;

        for (const item of cartItems) {
            await connection.query(
                `INSERT INTO order_items (order_id, product_id, quantity, price)
                 VALUES (?, ?, ?, ?)`,
                [orderId, item.product_id, item.quantity, item.price]
            );
            await connection.query(
                'UPDATE products SET quantity = quantity - ? WHERE product_id = ?',
                [item.quantity, item.product_id]
            );
        }

        await connection.query(
            `INSERT INTO delivery
             (order_id, full_name, phone, county, address, delivery_method, delivery_status)
             VALUES (?, ?, ?, ?, ?, ?, 'Pending')`,
            [orderId, fullName, phone, county, address, deliveryMethod]
        );

        await connection.query(
            `INSERT INTO payments
             (order_id, payment_method, amount, payment_status, transaction_reference)
             VALUES (?, ?, ?, 'Pending', ?)`,
            [orderId, paymentMethod, totalAmount, transactionReference || null]
        );

        await connection.query(
            'DELETE FROM cart WHERE user_id = ?',
            [req.user.user_id]
        );

        await connection.commit();
        res.status(201).json({
            message: 'Order placed successfully.',
            order_id: orderId,
            total_amount: totalAmount
        });
    } catch (error) {
        if (connection) {
            await connection.rollback();
        }
        console.error('Checkout error:', error.message);
        res.status(500).json({ message: 'Checkout failed. Please try again.' });
    } finally {
        if (connection) {
            connection.release();
        }
    }
};

const listOrders = async (req, res) => {
    try {
        let query;
        let params;

        if (req.user.role === 'Buyer') {
            query = `SELECT o.*, d.full_name, d.phone, d.county, d.address,
                            d.delivery_method, d.delivery_status,
                            p.payment_method, p.amount AS payment_amount,
                            p.payment_status, p.transaction_reference
                     FROM orders o
                     LEFT JOIN delivery d ON d.order_id = o.order_id
                     LEFT JOIN payments p ON p.order_id = o.order_id
                     WHERE o.user_id = ?
                     ORDER BY o.order_date DESC`;
            params = [req.user.user_id];
        } else if (req.user.role === 'Farmer') {
            query = `SELECT DISTINCT o.*, d.full_name, d.phone, d.county, d.address,
                            d.delivery_method, d.delivery_status,
                            p.payment_method, p.amount AS payment_amount,
                            p.payment_status
                     FROM orders o
                     JOIN order_items oi ON oi.order_id = o.order_id
                     JOIN products pr ON pr.product_id = oi.product_id
                     JOIN farmers f ON f.farmer_id = pr.farmer_id
                     LEFT JOIN delivery d ON d.order_id = o.order_id
                     LEFT JOIN payments p ON p.order_id = o.order_id
                     WHERE f.user_id = ?
                     ORDER BY o.order_date DESC`;
            params = [req.user.user_id];
        } else {
            query = `SELECT o.*, d.full_name, d.phone, d.county, d.address,
                            d.delivery_method, d.delivery_status,
                            p.payment_method, p.amount AS payment_amount,
                            p.payment_status
                     FROM orders o
                     LEFT JOIN delivery d ON d.order_id = o.order_id
                     LEFT JOIN payments p ON p.order_id = o.order_id
                     ORDER BY o.order_date DESC`;
            params = [];
        }

        const [orders] = await db.query(query, params);
        res.status(200).json({ orders });
    } catch (error) {
        console.error('List-orders error:', error.message);
        res.status(500).json({ message: 'Could not load orders.' });
    }
};

const getOrder = async (req, res) => {
    try {
        const orderId = toPositiveInteger(req.params.orderId);
        if (!orderId) {
            return res.status(400).json({ message: 'Invalid order ID.' });
        }

        const [access] = await db.query(
            `SELECT o.order_id
             FROM orders o
             WHERE o.order_id = ?
               AND (
                    o.user_id = ?
                    OR ? = 'Admin'
                    OR EXISTS (
                        SELECT 1
                        FROM order_items oi
                        JOIN products pr ON pr.product_id = oi.product_id
                        JOIN farmers f ON f.farmer_id = pr.farmer_id
                        WHERE oi.order_id = o.order_id
                          AND f.user_id = ?
                          AND ? = 'Farmer'
                    )
               )
             LIMIT 1`,
            [orderId, req.user.user_id, req.user.role, req.user.user_id, req.user.role]
        );

        if (!access.length) {
            return res.status(404).json({ message: 'Order not found.' });
        }

        const [orders] = await db.query(
            `SELECT o.*, d.full_name, d.phone, d.county, d.address,
                    d.delivery_method, d.delivery_status,
                    p.payment_method, p.amount AS payment_amount,
                    p.payment_status, p.transaction_reference
             FROM orders o
             LEFT JOIN delivery d ON d.order_id = o.order_id
             LEFT JOIN payments p ON p.order_id = o.order_id
             WHERE o.order_id = ?
             LIMIT 1`,
            [orderId]
        );
        const [items] = await db.query(
            `SELECT oi.order_item_id, oi.product_id, oi.quantity, oi.price,
                    pr.product_name, pr.category, pr.image
             FROM order_items oi
             JOIN products pr ON pr.product_id = oi.product_id
             WHERE oi.order_id = ?
             ORDER BY oi.order_item_id`,
            [orderId]
        );

        res.status(200).json({ order: orders[0], items });
    } catch (error) {
        console.error('Get-order error:', error.message);
        res.status(500).json({ message: 'Could not load the order.' });
    }
};

const updateOrderStatus = async (req, res) => {
    try {
        const orderId = toPositiveInteger(req.params.orderId);
        const status = String(req.body.status || '').trim();
        if (!orderId) {
            return res.status(400).json({ message: 'Invalid order ID.' });
        }
        if (!['Pending', 'Confirmed', 'Shipped', 'Delivered'].includes(status)) {
            return res.status(400).json({ message: 'Invalid order status.' });
        }

        if (req.user.role === 'Farmer') {
            const [access] = await db.query(
                `SELECT 1
                 FROM order_items oi
                 JOIN products pr ON pr.product_id = oi.product_id
                 JOIN farmers f ON f.farmer_id = pr.farmer_id
                 WHERE oi.order_id = ? AND f.user_id = ?
                 LIMIT 1`,
                [orderId, req.user.user_id]
            );
            if (!access.length) {
                return res.status(404).json({ message: 'Order not found or not associated with you.' });
            }
        }

        const [result] = await db.query(
            'UPDATE orders SET status = ? WHERE order_id = ?',
            [status, orderId]
        );
        if (result.affectedRows === 0) {
            return res.status(404).json({ message: 'Order not found.' });
        }

        res.status(200).json({ message: 'Order status updated.' });
    } catch (error) {
        console.error('Update-order-status error:', error.message);
        res.status(500).json({ message: 'Could not update the order.' });
    }
};

const cancelOrder = async (req, res) => {
    const orderId = toPositiveInteger(req.params.orderId);
    if (!orderId) {
        return res.status(400).json({ message: 'Invalid order ID.' });
    }

    let connection;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();

        const [orders] = await connection.query(
            'SELECT order_id, user_id, status FROM orders WHERE order_id = ? LIMIT 1 FOR UPDATE',
            [orderId]
        );
        if (!orders.length) {
            await connection.rollback();
            return res.status(404).json({ message: 'Order not found.' });
        }

        const order = orders[0];
        if (req.user.role === 'Buyer' && order.user_id !== req.user.user_id) {
            await connection.rollback();
            return res.status(404).json({ message: 'Order not found.' });
        }

        if (!['Pending', 'Confirmed'].includes(order.status)) {
            await connection.rollback();
            return res.status(409).json({
                message: 'This order can no longer be cancelled.'
            });
        }

        const [items] = await connection.query(
            'SELECT product_id, quantity FROM order_items WHERE order_id = ?',
            [orderId]
        );

        for (const item of items) {
            await connection.query(
                'UPDATE products SET quantity = quantity + ? WHERE product_id = ?',
                [item.quantity, item.product_id]
            );
        }

        await connection.query(
            'UPDATE orders SET status = ? WHERE order_id = ?',
            ['Cancelled', orderId]
        );
        await connection.commit();

        res.status(200).json({ message: 'Order cancelled successfully.' });
    } catch (error) {
        if (connection) {
            await connection.rollback();
        }
        console.error('Cancel-order error:', error.message);
        res.status(500).json({ message: 'Could not cancel the order.' });
    } finally {
        if (connection) {
            connection.release();
        }
    }
};

module.exports = {
    checkout,
    listOrders,
    getOrder,
    updateOrderStatus,
    cancelOrder
};
