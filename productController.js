const db = require('../config/db');

const toPositiveInteger = (value) => {
    const number = Number(value);
    return Number.isInteger(number) && number > 0 ? number : null;
};

const getFarmerId = async (userId) => {
    const [farmers] = await db.query(
        'SELECT farmer_id FROM farmers WHERE user_id = ? LIMIT 1',
        [userId]
    );
    return farmers.length ? farmers[0].farmer_id : null;
};

const listProducts = async (req, res) => {
    try {
        const county = String(req.query.county || '').trim();
        const category = String(req.query.category || '').trim();
        const conditions = [];
        const params = [];

        if (county) {
            conditions.push('p.county = ?');
            params.push(county);
        }
        if (category) {
            conditions.push('(p.category = ? OR c.category_name = ?)');
            params.push(category, category);
        }

        const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
        const [products] = await db.query(
            `SELECT p.product_id, p.product_name, p.category, p.price,
                    p.quantity, p.county, p.description, p.image,
                    u.full_name AS farmer_name, u.phone AS farmer_phone
             FROM products p
             JOIN farmers f ON f.farmer_id = p.farmer_id
             JOIN users u ON u.user_id = f.user_id
             LEFT JOIN categories c ON c.category_id = p.category_id
             ${where}
             ORDER BY p.product_id DESC`,
            params
        );

        res.status(200).json({ products });
    } catch (error) {
        console.error('List-products error:', error.message);
        res.status(500).json({ message: 'Could not load products.' });
    }
};

const getProduct = async (req, res) => {
    try {
        const productId = toPositiveInteger(req.params.productId);
        if (!productId) {
            return res.status(400).json({ message: 'Invalid product ID.' });
        }

        const [products] = await db.query(
            `SELECT p.product_id, p.product_name, p.category, p.price,
                    p.quantity, p.county, p.description, p.image,
                    u.full_name AS farmer_name, u.phone AS farmer_phone
             FROM products p
             JOIN farmers f ON f.farmer_id = p.farmer_id
             JOIN users u ON u.user_id = f.user_id
             WHERE p.product_id = ?
             LIMIT 1`,
            [productId]
        );

        if (!products.length) {
            return res.status(404).json({ message: 'Product not found.' });
        }

        res.status(200).json({ product: products[0] });
    } catch (error) {
        console.error('Get-product error:', error.message);
        res.status(500).json({ message: 'Could not load the product.' });
    }
};

const createProduct = async (req, res) => {
    try {
        const farmerId = await getFarmerId(req.user.user_id);
        if (!farmerId) {
            return res.status(403).json({ message: 'A farmer profile is required.' });
        }

        const productName = String(req.body.product_name || '').trim();
        const category = String(req.body.category || '').trim();
        const county = String(req.body.county || '').trim();
        const description = String(req.body.description || '').trim();
        const image = String(req.body.image || '').trim();
        const price = Number(req.body.price);
        const quantity = Number(req.body.quantity);
        const categoryId = req.body.category_id === undefined || req.body.category_id === null
            ? null
            : toPositiveInteger(req.body.category_id);

        if (!productName || !category || !county) {
            return res.status(400).json({
                message: 'Product name, category and county are required.'
            });
        }
        if (!Number.isFinite(price) || price <= 0) {
            return res.status(400).json({ message: 'Price must be greater than zero.' });
        }
        if (!Number.isInteger(quantity) || quantity < 0) {
            return res.status(400).json({ message: 'Quantity must be zero or greater.' });
        }
        if (req.body.category_id !== undefined && req.body.category_id !== null && !categoryId) {
            return res.status(400).json({ message: 'Invalid category ID.' });
        }

        if (categoryId) {
            const [categories] = await db.query(
                'SELECT category_id FROM categories WHERE category_id = ? LIMIT 1',
                [categoryId]
            );
            if (!categories.length) {
                return res.status(400).json({ message: 'Category ID does not exist.' });
            }
        }

        const [result] = await db.query(
            `INSERT INTO products
             (farmer_id, product_name, category, price, quantity, county, description, image, category_id)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [farmerId, productName, category, price, quantity, county, description || null, image || null, categoryId]
        );

        res.status(201).json({
            message: 'Product created successfully.',
            product_id: result.insertId
        });
    } catch (error) {
        console.error('Create-product error:', error.message);
        res.status(500).json({ message: 'Could not create the product.' });
    }
};

const listMyProducts = async (req, res) => {
    try {
        const farmerId = await getFarmerId(req.user.user_id);
        if (!farmerId) {
            return res.status(403).json({ message: 'A farmer profile is required.' });
        }

        const [products] = await db.query(
            `SELECT product_id, product_name, category, price, quantity,
                    county, description, image, category_id
             FROM products
             WHERE farmer_id = ?
             ORDER BY product_id DESC`,
            [farmerId]
        );

        res.status(200).json({ products });
    } catch (error) {
        console.error('List-my-products error:', error.message);
        res.status(500).json({ message: 'Could not load your products.' });
    }
};

const updateProduct = async (req, res) => {
    try {
        const productId = toPositiveInteger(req.params.productId);
        if (!productId) {
            return res.status(400).json({ message: 'Invalid product ID.' });
        }

        const farmerId = await getFarmerId(req.user.user_id);
        if (!farmerId) {
            return res.status(403).json({ message: 'A farmer profile is required.' });
        }

        const [owned] = await db.query(
            'SELECT product_id FROM products WHERE product_id = ? AND farmer_id = ? LIMIT 1',
            [productId, farmerId]
        );
        if (!owned.length) {
            return res.status(404).json({ message: 'Product not found or not owned by you.' });
        }

        const allowedFields = {
            product_name: 'product_name',
            category: 'category',
            county: 'county',
            description: 'description',
            image: 'image',
            price: 'price',
            quantity: 'quantity',
            category_id: 'category_id'
        };
        const updates = [];
        const params = [];

        for (const [bodyKey, column] of Object.entries(allowedFields)) {
            if (!Object.prototype.hasOwnProperty.call(req.body, bodyKey)) continue;

            let value = req.body[bodyKey];
            if (['product_name', 'category', 'county', 'description', 'image'].includes(bodyKey)) {
                value = String(value ?? '').trim();
            }
            if (bodyKey === 'price') {
                value = Number(value);
                if (!Number.isFinite(value) || value <= 0) {
                    return res.status(400).json({ message: 'Price must be greater than zero.' });
                }
            }
            if (bodyKey === 'quantity') {
                value = Number(value);
                if (!Number.isInteger(value) || value < 0) {
                    return res.status(400).json({ message: 'Quantity must be zero or greater.' });
                }
            }
            if (bodyKey === 'category_id') {
                value = value === null || value === '' ? null : toPositiveInteger(value);
                if (value === undefined || (value !== null && !value)) {
                    return res.status(400).json({ message: 'Invalid category ID.' });
                }
            }

            if (['product_name', 'category', 'county'].includes(bodyKey) && !value) {
                return res.status(400).json({ message: `${bodyKey} cannot be empty.` });
            }
            if (bodyKey === 'category_id' && value) {
                const [categories] = await db.query(
                    'SELECT category_id FROM categories WHERE category_id = ? LIMIT 1',
                    [value]
                );
                if (!categories.length) {
                    return res.status(400).json({ message: 'Category ID does not exist.' });
                }
            }

            updates.push(`${column} = ?`);
            params.push(value || (bodyKey === 'description' || bodyKey === 'image' ? null : value));
        }

        if (!updates.length) {
            return res.status(400).json({ message: 'Provide at least one field to update.' });
        }

        params.push(productId, farmerId);
        await db.query(
            `UPDATE products SET ${updates.join(', ')}
             WHERE product_id = ? AND farmer_id = ?`,
            params
        );

        res.status(200).json({ message: 'Product updated successfully.' });
    } catch (error) {
        console.error('Update-product error:', error.message);
        res.status(500).json({ message: 'Could not update the product.' });
    }
};

const deleteProduct = async (req, res) => {
    try {
        const productId = toPositiveInteger(req.params.productId);
        if (!productId) {
            return res.status(400).json({ message: 'Invalid product ID.' });
        }

        const farmerId = await getFarmerId(req.user.user_id);
        if (!farmerId) {
            return res.status(403).json({ message: 'A farmer profile is required.' });
        }

        const [result] = await db.query(
            'DELETE FROM products WHERE product_id = ? AND farmer_id = ?',
            [productId, farmerId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ message: 'Product not found or not owned by you.' });
        }

        res.status(200).json({ message: 'Product deleted successfully.' });
    } catch (error) {
        console.error('Delete-product error:', error.message);
        res.status(500).json({ message: 'Could not delete the product.' });
    }
};

module.exports = {
    listProducts,
    getProduct,
    createProduct,
    listMyProducts,
    updateProduct,
    deleteProduct
};
