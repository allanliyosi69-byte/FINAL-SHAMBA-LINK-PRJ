
const db = require('../config/db');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const normalizeEmail = (email) => String(email || '').trim().toLowerCase();

const isValidEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

const registerUser = async (req, res) => {
    try {
        const full_name = String(req.body.full_name || '').trim();
        const email = normalizeEmail(req.body.email);
        const phone = String(req.body.phone || '').trim();
        const password = req.body.password;
        const role = String(req.body.role || '').trim();
        const county = String(req.body.county || '').trim();
        const farm_location = String(req.body.farm_location || '').trim();

        // 1. Check required fields
        if (!full_name || !email || !password || !role) {
            return res.status(400).json({
                message: 'Please provide all required fields.'
            });
        }

        if (!isValidEmail(email)) {
            return res.status(400).json({
                message: 'Please provide a valid email address.'
            });
        }

        if (String(password).length < 10) {
            return res.status(400).json({
                message: 'Password must be at least 10 characters.'
            });
        }

        // 2. Allow only Buyer or Farmer
        if (!['Buyer', 'Farmer'].includes(role)) {
            return res.status(400).json({
                message: 'Role must be Buyer or Farmer.'
            });
        }

        // 3. Farmers must provide a county
        if (role === 'Farmer' && !county) {
            return res.status(400).json({
                message: 'County is required for farmers.'
            });
        }

        // 4. Check whether email already exists
        const [existingUser] = await db.query(
            'SELECT user_id FROM users WHERE email = ?',
            [email]
        );

        if (existingUser.length > 0) {
            return res.status(409).json({
                message: 'This email is already registered.'
            });
        }

        // 5. Hash the password
        const hashedPassword = await bcrypt.hash(password, 12);

        // 6. Start database transaction
        const connection = await db.getConnection();

        try {
            await connection.beginTransaction();

            // Create user account
            const [userResult] = await connection.query(
                `INSERT INTO users 
                (full_name, email, phone, password, role)
                VALUES (?, ?, ?, ?, ?)`,
                [full_name, email, phone || null, hashedPassword, role]
            );

            // Create farmer profile if role is Farmer
            if (role === 'Farmer') {
                await connection.query(
                    `INSERT INTO farmers 
                    (user_id, county, farm_location)
                    VALUES (?, ?, ?)`,
                    [userResult.insertId, county, farm_location || null]
                );
            }

            await connection.commit();

            res.status(201).json({
                message: 'Account created successfully!',
                user: {
                    user_id: userResult.insertId,
                    full_name,
                    email,
                    role
                }
            });

        } catch (error) {
            await connection.rollback();
            throw error;

        } finally {
            connection.release();
        }

    } catch (error) {
        console.error('Registration error:', error.message);

        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                message: 'This email is already registered.'
            });
        }

        res.status(500).json({
            message: 'Registration failed. Please try again.'
        });
    }
};


const loginUser = async (req, res) => {
    try {
        const email = normalizeEmail(req.body.email);
        const password = req.body.password;

        // 1. Check required fields
        if (!email || !password) {
            return res.status(400).json({
                message: 'Email and password are required.'
            });
        }

        if (!isValidEmail(email)) {
            return res.status(400).json({
                message: 'Please provide a valid email address.'
            });
        }

        // 2. Find the user
        const [users] = await db.query(
            'SELECT * FROM users WHERE email = ?',
            [email]
        );

        if (users.length === 0) {
            return res.status(401).json({
                message: 'Invalid email or password.'
            });
        }

        const user = users[0];

        // 3. Verify password
        const passwordMatch = await bcrypt.compare(
            password,
            user.password
        );

        if (!passwordMatch) {
            return res.status(401).json({
                message: 'Invalid email or password.'
            });
        }

        // 4. Generate JWT token
        if (!process.env.JWT_SECRET) {
            throw new Error('JWT_SECRET is not configured.');
        }

        const token = jwt.sign(
            {
                user_id: user.user_id,
                role: user.role
            },
            process.env.JWT_SECRET,
            { expiresIn: '1d' }
        );

        // 5. Send successful response
        res.status(200).json({
            message: 'Login successful!',
            token,
            user: {
                user_id: user.user_id,
                full_name: user.full_name,
                email: user.email,
                role: user.role
            }
        });

    } catch (error) {
        console.error('Login error:', error.message);

        res.status(500).json({
            message: 'Login failed. Please try again.'
        });
    }
};

const getCurrentUser = async (req, res) => {
    try {
        const [users] = await db.query(
            `SELECT u.user_id, u.full_name, u.email, u.phone, u.role,
                    f.county, f.farm_location
             FROM users u
             LEFT JOIN farmers f ON f.user_id = u.user_id
             WHERE u.user_id = ?
             LIMIT 1`,
            [req.user.user_id]
        );

        if (users.length === 0) {
            return res.status(404).json({
                message: 'User account not found.'
            });
        }

        res.status(200).json({
            user: users[0]
        });
    } catch (error) {
        console.error('Current-user error:', error.message);
        res.status(500).json({
            message: 'Could not retrieve the user account.'
        });
    }
};

module.exports = { registerUser, loginUser, getCurrentUser };


