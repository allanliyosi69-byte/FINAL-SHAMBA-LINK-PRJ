const db = require('../config/db');

const toPositiveInteger = (value) => {
    const number = Number(value);
    return Number.isInteger(number) && number > 0 ? number : null;
};

const getCart = async (req, res) => {
    try {
        const [items] = await db.query(
            `SELECT c.cart_id, c.quantity,
                    p.product_id, p.product_name, p.category, p.price,
                    p.quantity AS stock_quantity, p.county, p.image
             FROM cart c
             JOIN products p ON p.product_id = c.product_id
             WHERE c.user_id = ?
             ORDER BY c.cart_id DESC`,
            [req.user.user_id]
        );

        const total = items.reduce(
            (sum, item) => sum + Number(item.price) * Number(item.quantity),
            0
        );

        res.status(200).json({
            items,
            item_count: items.reduce((sum, item) => sum + Number(item.quantity), 0),
            total
        });
    } catch (error) {
        console.error('Get-cart error:', error.message);
        res.status(500).json({ message: 'Could not load the cart.' });
    }
};

const addCartItem = async (req, res) => {
    try {
        const body = req.body || {};
        const productId = toPositiveInteger(body.product_id);
        const quantity = body.quantity === undefined ? 1 : toPositiveInteger(body.quantity);

        if (!productId) {
            return res.status(400).json({ message: 'A valid product ID is required.' });
        }
        if (!quantity) {
            return res.status(400).json({ message: 'Quantity must be a positive integer.' });
        }

        const [products] = await db.query(
            'SELECT product_id, quantity FROM products WHERE product_id = ? LIMIT 1',
            [productId]
        );
        if (!products.length) {
            return res.status(404).json({ message: 'Product not found.' });
        }
        if (quantity > products[0].quantity) {
            return res.status(400).json({ message: 'Requested quantity exceeds available stock.' });
        }

        const [existing] = await db.query(
            'SELECT cart_id, quantity FROM cart WHERE user_id = ? AND product_id = ? LIMIT 1',
            [req.user.user_id, productId]
        );

        if (existing.length) {
            const nextQuantity = existing[0].quantity + quantity;
            if (nextQuantity > products[0].quantity) {
                return res.status(400).json({ message: 'Requested quantity exceeds available stock.' });
            }
            await db.query(
                'UPDATE cart SET quantity = ? WHERE cart_id = ? AND user_id = ?',
                [nextQuantity, existing[0].cart_id, req.user.user_id]
            );
        } else {
            await db.query(
                'INSERT INTO cart (user_id, product_id, quantity) VALUES (?, ?, ?)',
                [req.user.user_id, productId, quantity]
            );
        }

        res.status(200).json({ message: 'Product added to the cart.' });
    } catch (error) {
        if (error.code === 'ER_NO_REFERENCED_ROW_2') {
            return res.status(404).json({ message: 'Product not found.' });
        }
        console.error('Add-cart-item error:', error.message);
        res.status(500).json({ message: 'Could not add the product to the cart.' });
    }
};

const updateCartItem = async (req, res) => {
    try {
        const cartId = toPositiveInteger(req.params.cartId);
        const quantity = toPositiveInteger(req.body.quantity);

        if (!cartId) {
            return res.status(400).json({ message: 'Invalid cart item ID.' });
        }
        if (!quantity) {
            return res.status(400).json({ message: 'Quantity must be greater than zero.' });
        }

        const [items] = await db.query(
            `SELECT c.cart_id, p.quantity AS stock_quantity
             FROM cart c
             JOIN products p ON p.product_id = c.product_id
             WHERE c.cart_id = ? AND c.user_id = ?
             LIMIT 1`,
            [cartId, req.user.user_id]
        );
        if (!items.length) {
            return res.status(404).json({ message: 'Cart item not found.' });
        }
        if (quantity > items[0].stock_quantity) {
            return res.status(400).json({ message: 'Requested quantity exceeds available stock.' });
        }

        await db.query(
            'UPDATE cart SET quantity = ? WHERE cart_id = ? AND user_id = ?',
            [quantity, cartId, req.user.user_id]
        );
        res.status(200).json({ message: 'Cart quantity updated.' });
    } catch (error) {
        console.error('Update-cart-item error:', error.message);
        res.status(500).json({ message: 'Could not update the cart item.' });
    }
};

const removeCartItem = async (req, res) => {
    try {
        const cartId = toPositiveInteger(req.params.cartId);
        if (!cartId) {
            return res.status(400).json({ message: 'Invalid cart item ID.' });
        }

        const [result] = await db.query(
            'DELETE FROM cart WHERE cart_id = ? AND user_id = ?',
            [cartId, req.user.user_id]
        );
        if (result.affectedRows === 0) {
            return res.status(404).json({ message: 'Cart item not found.' });
        }

        res.status(200).json({ message: 'Cart item removed.' });
    } catch (error) {
        console.error('Remove-cart-item error:', error.message);
        res.status(500).json({ message: 'Could not remove the cart item.' });
    }
};

const clearCart = async (req, res) => {
    try {
        await db.query('DELETE FROM cart WHERE user_id = ?', [req.user.user_id]);
        res.status(200).json({ message: 'Cart cleared.' });
    } catch (error) {
        console.error('Clear-cart error:', error.message);
        res.status(500).json({ message: 'Could not clear the cart.' });
    }
};

module.exports = {
    getCart,
    addCartItem,
    updateCartItem,
    removeCartItem,
    clearCart
};
