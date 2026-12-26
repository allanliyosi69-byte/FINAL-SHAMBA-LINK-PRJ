const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

const app = require('../server');
const db = require('../config/db');

let server;
let baseUrl;
const suffix = `${Date.now()}-${process.pid}`;
const farmerEmail = `farmer-${suffix}@example.test`;
const buyerEmail = `buyer-${suffix}@example.test`;
let farmerToken;
let buyerToken;
let createdProductId;
let createdOrderId;
let farmerUserId;
let buyerUserId;

test.before(async () => {
    await new Promise((resolve) => {
        server = app.listen(0, '127.0.0.1', resolve);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
    if (createdOrderId) {
        await db.query('DELETE FROM order_items WHERE order_id = ?', [createdOrderId]).catch(() => {});
        await db.query('DELETE FROM delivery WHERE order_id = ?', [createdOrderId]).catch(() => {});
        await db.query('DELETE FROM payments WHERE order_id = ?', [createdOrderId]).catch(() => {});
        await db.query('DELETE FROM orders WHERE order_id = ?', [createdOrderId]).catch(() => {});
    }
    if (createdProductId) {
        await db.query('DELETE FROM products WHERE product_id = ?', [createdProductId]).catch(() => {});
    }
    if (farmerUserId) {
        await db.query('DELETE FROM farmers WHERE user_id = ?', [farmerUserId]).catch(() => {});
        await db.query('DELETE FROM users WHERE user_id = ?', [farmerUserId]).catch(() => {});
    }
    if (buyerUserId) {
        await db.query('DELETE FROM users WHERE user_id = ?', [buyerUserId]).catch(() => {});
    }
    if (server) {
        await new Promise((resolve, reject) => {
            server.close((error) => error ? reject(error) : resolve());
        });
    }
    await db.end();
});

test('database health endpoint reports a connected database', async () => {
    const response = await fetch(`${baseUrl}/api/health`);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.status, 'ok');
    assert.equal(body.database, 'connected');
    assert.ok(['configured', 'not-configured'].includes(body.mpesa));
});

test('public products endpoint returns product data', async () => {
    const response = await fetch(`${baseUrl}/api/products`);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.ok(Array.isArray(body.products));
});

test('production server serves the homepage', async () => {
    const response = await fetch(`${baseUrl}/`);
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.match(html, /SHAMBA KENYA LINK/);
});

test('unapproved cross-origin sites receive no CORS permission', async () => {
    const response = await fetch(`${baseUrl}/api/health`, {
        headers: { Origin: 'https://unapproved.example' }
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('access-control-allow-origin'), null);
});

test('protected buyer cart rejects missing authentication', async () => {
    const response = await fetch(`${baseUrl}/api/cart`);
    assert.equal(response.status, 401);
});

test('protected routes reject malformed authentication tokens', async () => {
    const response = await fetch(`${baseUrl}/api/cart`, {
        headers: { Authorization: 'Bearer malformed-token' }
    });
    assert.equal(response.status, 401);
});

test('cart rejects non-positive quantities instead of silently defaulting to one', async () => {
    const token = jwt.sign(
        { user_id: 999999, role: 'Buyer' },
        process.env.JWT_SECRET,
        { expiresIn: '5m' }
    );
    const response = await fetch(`${baseUrl}/api/cart/items`, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({ product_id: 1, quantity: 0 })
    });
    assert.equal(response.status, 400);
    assert.match((await response.json()).message, /positive integer/);
});

test('farmer-only product creation rejects buyer accounts', async () => {
    const token = jwt.sign(
        { user_id: 999999, role: 'Buyer' },
        process.env.JWT_SECRET,
        { expiresIn: '5m' }
    );
    const response = await fetch(`${baseUrl}/api/products`, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            product_name: 'Test product',
            category: 'Vegetables',
            county: 'Nairobi',
            price: 100,
            quantity: 1
        })
    });
    assert.equal(response.status, 403);
});

test('M-Pesa STK Push rejects missing authentication', async () => {
    const response = await fetch(`${baseUrl}/api/payments/mpesa/stk-push`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order_id: 1, phone: '0712345678' })
    });
    assert.equal(response.status, 401);
});

test('M-Pesa status rejects missing authentication', async () => {
    const response = await fetch(`${baseUrl}/api/payments/mpesa/status/1`);
    assert.equal(response.status, 401);
});

test('M-Pesa callback rejects an invalid payload', async () => {
    const response = await fetch(`${baseUrl}/api/payments/mpesa/callback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
    });
    assert.equal(response.status, 400);
});

test('buyer and farmer accounts can register and authenticate', async () => {
    const farmerResponse = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            full_name: 'Smoke Test Farmer',
            email: farmerEmail,
            phone: '0712345678',
            password: 'FarmerPassword123',
            role: 'Farmer',
            county: 'Nakuru',
            farm_location: 'Nakuru test farm'
        })
    });
    assert.equal(farmerResponse.status, 201);
    const farmerRegistration = await farmerResponse.json();
    farmerUserId = farmerRegistration.user.user_id;

    const buyerResponse = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            full_name: 'Smoke Test Buyer',
            email: buyerEmail,
            phone: '0722345678',
            password: 'BuyerPassword123',
            role: 'Buyer'
        })
    });
    assert.equal(buyerResponse.status, 201);
    const buyerRegistration = await buyerResponse.json();
    buyerUserId = buyerRegistration.user.user_id;

    const loginResponse = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: buyerEmail, password: 'BuyerPassword123' })
    });
    assert.equal(loginResponse.status, 200);
    const login = await loginResponse.json();
    buyerToken = login.token;
    assert.equal(login.user.role, 'Buyer');

    const farmerLoginResponse = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: farmerEmail, password: 'FarmerPassword123' })
    });
    assert.equal(farmerLoginResponse.status, 200);
    const farmerLogin = await farmerLoginResponse.json();
    farmerToken = farmerLogin.token;
    assert.equal(farmerLogin.user.role, 'Farmer');
});

test('farmer listing is visible to buyers and can reach cart checkout', async () => {
    assert.ok(farmerToken);
    assert.ok(buyerToken);

    const createResponse = await fetch(`${baseUrl}/api/products`, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${farmerToken}`,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            product_name: 'Smoke Test Tomatoes',
            category: 'Vegetables',
            county: 'Nakuru',
            price: 125,
            quantity: 5,
            description: 'Automated end-to-end smoke test listing'
        })
    });
    assert.equal(createResponse.status, 201);
    const created = await createResponse.json();
    createdProductId = created.product_id;

    const publicResponse = await fetch(`${baseUrl}/api/products`);
    assert.equal(publicResponse.status, 200);
    const publicProducts = await publicResponse.json();
    assert.ok(publicProducts.products.some((product) => product.product_id === createdProductId));

    const cartResponse = await fetch(`${baseUrl}/api/cart/items`, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${buyerToken}`,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({ product_id: createdProductId, quantity: 2 })
    });
    assert.equal(cartResponse.status, 200);

    const checkoutResponse = await fetch(`${baseUrl}/api/orders/checkout`, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${buyerToken}`,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            full_name: 'Smoke Test Buyer',
            phone: '0722345678',
            county: 'Nairobi',
            address: 'Automated test delivery address',
            delivery_method: 'Standard',
            payment_method: 'Cash on Delivery'
        })
    });
    assert.equal(checkoutResponse.status, 201);
    const checkout = await checkoutResponse.json();
    createdOrderId = checkout.order_id;
    assert.equal(Number(checkout.total_amount), 250);

    const orderResponse = await fetch(`${baseUrl}/api/orders/${createdOrderId}`, {
        headers: { Authorization: `Bearer ${buyerToken}` }
    });
    assert.equal(orderResponse.status, 200);
    const order = await orderResponse.json();
    assert.equal(order.order.payment_status, 'Pending');
    assert.equal(order.order.status, 'Pending');

    const cancelResponse = await fetch(`${baseUrl}/api/orders/${createdOrderId}/cancel`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${buyerToken}` }
    });
    assert.equal(cancelResponse.status, 200);
});

test('unknown API routes return a JSON 404', async () => {
    const response = await fetch(`${baseUrl}/api/does-not-exist`);
    assert.equal(response.status, 404);
    const body = await response.json();
    assert.match(body.message, /was not found/);
});
