const express = require('express');
const router = express.Router();

const verifyToken = require('../middleware/authMiddleware');
const authorizeRoles = require('../middleware/roleMiddleware');
const {
    listProducts,
    getProduct,
    createProduct,
    listMyProducts,
    updateProduct,
    deleteProduct
} = require('../controllers/productController');

router.get('/', listProducts);
router.get('/mine', verifyToken, authorizeRoles('Farmer'), listMyProducts);
router.post('/', verifyToken, authorizeRoles('Farmer'), createProduct);
router.get('/:productId', getProduct);
router.patch('/:productId', verifyToken, authorizeRoles('Farmer'), updateProduct);
router.put('/:productId', verifyToken, authorizeRoles('Farmer'), updateProduct);
router.delete('/:productId', verifyToken, authorizeRoles('Farmer'), deleteProduct);

module.exports = router;
