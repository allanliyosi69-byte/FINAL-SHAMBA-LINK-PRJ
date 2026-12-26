const express = require('express');
const router = express.Router();

const verifyToken = require('../middleware/authMiddleware');
const authorizeRoles = require('../middleware/roleMiddleware');
const {
    initiateMpesaPayment,
    mpesaCallback,
    getMpesaStatus
} = require('../controllers/paymentController');

router.post('/mpesa/callback', mpesaCallback);
router.post('/mpesa/stk-push', verifyToken, authorizeRoles('Buyer'), initiateMpesaPayment);
router.get('/mpesa/status/:orderId', verifyToken, getMpesaStatus);

module.exports = router;
