const express = require('express');
const router = express.Router();

const verifyToken = require('../middleware/authMiddleware');
const authorizeRoles = require('../middleware/roleMiddleware');
const {
    checkout,
    listOrders,
    getOrder,
    updateOrderStatus,
    cancelOrder
} = require('../controllers/orderController');

router.use(verifyToken);

router.post('/checkout', authorizeRoles('Buyer'), checkout);
router.get('/', listOrders);
router.get('/:orderId', getOrder);
router.patch('/:orderId/status', authorizeRoles('Admin', 'Farmer'), updateOrderStatus);
router.post('/:orderId/cancel', authorizeRoles('Buyer', 'Admin'), cancelOrder);

module.exports = router;
