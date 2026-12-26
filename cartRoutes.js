const express = require('express');
const router = express.Router();

const verifyToken = require('../middleware/authMiddleware');
const authorizeRoles = require('../middleware/roleMiddleware');
const {
    getCart,
    addCartItem,
    updateCartItem,
    removeCartItem,
    clearCart
} = require('../controllers/cartController');

router.use(verifyToken, authorizeRoles('Buyer'));

router.get('/', getCart);
router.post('/items', addCartItem);
router.patch('/items/:cartId', updateCartItem);
router.delete('/items/:cartId', removeCartItem);
router.delete('/', clearCart);

module.exports = router;
