-- Shamba Link Express API schema (MySQL 8+).
-- Select the database configured by DB_NAME before running this file.

CREATE TABLE IF NOT EXISTS users (
    user_id INT NOT NULL AUTO_INCREMENT,
    full_name VARCHAR(100) NOT NULL,
    email VARCHAR(100) NOT NULL,
    phone VARCHAR(20) NULL,
    password VARCHAR(255) NOT NULL,
    role ENUM('Buyer', 'Farmer', 'Admin') NOT NULL,
    created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id),
    UNIQUE KEY users_email_unique (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS farmers (
    farmer_id INT NOT NULL AUTO_INCREMENT,
    user_id INT NOT NULL,
    county VARCHAR(50) NOT NULL,
    farm_location VARCHAR(100) NULL,
    description TEXT NULL,
    PRIMARY KEY (farmer_id),
    UNIQUE KEY farmers_user_unique (user_id),
    CONSTRAINT farmers_user_fk
        FOREIGN KEY (user_id) REFERENCES users (user_id)
        ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS categories (
    category_id INT NOT NULL AUTO_INCREMENT,
    category_name VARCHAR(50) NOT NULL,
    description TEXT NULL,
    PRIMARY KEY (category_id),
    UNIQUE KEY categories_name_unique (category_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS products (
    product_id INT NOT NULL AUTO_INCREMENT,
    farmer_id INT NOT NULL,
    product_name VARCHAR(100) NOT NULL,
    category VARCHAR(50) NOT NULL,
    price DECIMAL(10, 2) NOT NULL,
    quantity INT NOT NULL,
    county VARCHAR(50) NOT NULL,
    description TEXT NULL,
    image MEDIUMTEXT NULL,
    category_id INT NULL,
    PRIMARY KEY (product_id),
    KEY products_farmer_idx (farmer_id),
    KEY products_category_idx (category_id),
    CONSTRAINT products_farmer_fk
        FOREIGN KEY (farmer_id) REFERENCES farmers (farmer_id),
    CONSTRAINT products_category_fk
        FOREIGN KEY (category_id) REFERENCES categories (category_id),
    CONSTRAINT products_price_positive CHECK (price > 0),
    CONSTRAINT products_quantity_nonnegative CHECK (quantity >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS cart (
    cart_id INT NOT NULL AUTO_INCREMENT,
    user_id INT NOT NULL,
    product_id INT NOT NULL,
    quantity INT NOT NULL DEFAULT 1,
    PRIMARY KEY (cart_id),
    UNIQUE KEY cart_user_product_unique (user_id, product_id),
    CONSTRAINT cart_user_fk
        FOREIGN KEY (user_id) REFERENCES users (user_id)
        ON DELETE CASCADE,
    CONSTRAINT cart_product_fk
        FOREIGN KEY (product_id) REFERENCES products (product_id)
        ON DELETE CASCADE,
    CONSTRAINT cart_quantity_positive CHECK (quantity > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS orders (
    order_id INT NOT NULL AUTO_INCREMENT,
    user_id INT NOT NULL,
    order_date TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
    total_amount DECIMAL(10, 2) NOT NULL,
    status ENUM('Pending', 'Confirmed', 'Shipped', 'Delivered', 'Cancelled')
        NULL DEFAULT 'Pending',
    PRIMARY KEY (order_id),
    KEY orders_user_date_idx (user_id, order_date),
    CONSTRAINT orders_user_fk
        FOREIGN KEY (user_id) REFERENCES users (user_id),
    CONSTRAINT orders_total_nonnegative CHECK (total_amount >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS order_items (
    order_item_id INT NOT NULL AUTO_INCREMENT,
    order_id INT NOT NULL,
    product_id INT NOT NULL,
    quantity INT NOT NULL,
    price DECIMAL(10, 2) NOT NULL,
    PRIMARY KEY (order_item_id),
    KEY order_items_order_idx (order_id),
    KEY order_items_product_idx (product_id),
    CONSTRAINT order_items_order_fk
        FOREIGN KEY (order_id) REFERENCES orders (order_id)
        ON DELETE CASCADE,
    CONSTRAINT order_items_product_fk
        FOREIGN KEY (product_id) REFERENCES products (product_id),
    CONSTRAINT order_items_quantity_positive CHECK (quantity > 0),
    CONSTRAINT order_items_price_nonnegative CHECK (price >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS delivery (
    delivery_id INT NOT NULL AUTO_INCREMENT,
    order_id INT NOT NULL,
    full_name VARCHAR(100) NOT NULL,
    phone VARCHAR(20) NOT NULL,
    county VARCHAR(50) NOT NULL,
    address VARCHAR(255) NOT NULL,
    delivery_method ENUM('Standard', 'Express') NULL DEFAULT 'Standard',
    delivery_status ENUM('Pending', 'Out for Delivery', 'Delivered')
        NULL DEFAULT 'Pending',
    PRIMARY KEY (delivery_id),
    UNIQUE KEY delivery_order_unique (order_id),
    CONSTRAINT delivery_order_fk
        FOREIGN KEY (order_id) REFERENCES orders (order_id)
        ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS payments (
    payment_id INT NOT NULL AUTO_INCREMENT,
    order_id INT NOT NULL,
    payment_method ENUM('M-Pesa', 'Cash on Delivery', 'Card') NOT NULL,
    amount DECIMAL(10, 2) NOT NULL,
    payment_status ENUM('Pending', 'Paid', 'Failed') NULL DEFAULT 'Pending',
    transaction_reference VARCHAR(100) NULL,
    payment_date TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (payment_id),
    UNIQUE KEY payments_order_unique (order_id),
    UNIQUE KEY payments_transaction_reference_unique (transaction_reference),
    CONSTRAINT payments_order_fk
        FOREIGN KEY (order_id) REFERENCES orders (order_id)
        ON DELETE CASCADE,
    CONSTRAINT payments_amount_nonnegative CHECK (amount >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Existing installations used VARCHAR(255), which cannot store the image
-- data URLs sent by the farmer listing form.
ALTER TABLE products MODIFY COLUMN image MEDIUMTEXT NULL;
