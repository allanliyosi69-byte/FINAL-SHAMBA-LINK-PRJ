
const express = require('express');
const router = express.Router();

const {
    registerUser,
    loginUser,
    getCurrentUser
} = require('../controllers/authController');
const verifyToken = require('../middleware/authMiddleware');

// Registration
router.post('/register', registerUser);

// Login
router.post('/login', loginUser);

// Current authenticated user
router.get('/me', verifyToken, getCurrentUser);

module.exports = router;
