"use strict";

const STORAGE_KEY = "farmerProducts";
const API_BASE = String(
    window.SHAMBA_API_BASE || "/api"
).replace(/\/$/, "");
const AUTH_TOKEN_KEY = "shambaAuthToken";
const AUTH_USER_KEY = "shambaAuthUser";
window.SHAMBA_BACKEND_API_ENABLED = true;

function getAuthToken() {
    return localStorage.getItem(AUTH_TOKEN_KEY) || "";
}

function getAuthUser() {
    try {
        return JSON.parse(localStorage.getItem(AUTH_USER_KEY) || "null");
    } catch (error) {
        return null;
    }
}

async function apiRequest(path, options = {}) {
    const headers = new Headers(options.headers || {});
    if (options.body && !headers.has("Content-Type")) {
        headers.set("Content-Type", "application/json");
    }
    const token = getAuthToken();
    if (token) headers.set("Authorization", `Bearer ${token}`);

    const response = await fetch(`${API_BASE}${path}`, {
        ...options,
        headers
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(data.message || "The server request failed.");
    }
    return data;
}

function setupBackendAuth() {
    const loginForm = document.getElementById("loginForm");
    const registerForm = document.getElementById("registerForm");
    const notice = document.getElementById("preview-auth-notice");

    if (loginForm) {
        loginForm.hidden = false;
        if (notice) notice.hidden = true;
        loginForm.addEventListener("submit", async (event) => {
            event.preventDefault();
            if (!loginForm.reportValidity()) return;
            const button = loginForm.querySelector("button[type='submit']");
            button.disabled = true;
            try {
                const data = await apiRequest("/auth/login", {
                    method: "POST",
                    body: JSON.stringify({
                        email: loginForm.elements.email.value,
                        password: loginForm.elements.password.value
                    })
                });
                localStorage.setItem(AUTH_TOKEN_KEY, data.token);
                localStorage.setItem(AUTH_USER_KEY, JSON.stringify(data.user));
                setMessage(document.getElementById("login-message"), data.message || "Login successful.", false);
                window.location.href = data.user.role === "Buyer" ? "products.html" : "dashboard.html";
            } catch (error) {
                setMessage(document.getElementById("login-message"), error.message, true);
                button.disabled = false;
            }
        });
    }

    if (registerForm) {
        registerForm.hidden = false;
        if (notice) notice.hidden = true;
        const roleSelect = registerForm.elements.role;
        const countyLabel = document.getElementById("registerCountyLabel");
        const countyInput = registerForm.elements.county;
        const farmLocationLabel = document.getElementById("registerFarmLocationLabel");
        const farmLocationInput = registerForm.elements.farmLocation;
        const syncRegistrationRole = () => {
            const isFarmer = roleSelect && roleSelect.value === "Farmer";
            if (countyLabel) countyLabel.textContent = isFarmer ? "County" : "County (optional)";
            if (countyInput) countyInput.required = Boolean(isFarmer);
            if (farmLocationLabel) farmLocationLabel.hidden = !isFarmer;
            if (farmLocationInput) {
                farmLocationInput.hidden = !isFarmer;
                farmLocationInput.required = false;
            }
        };
        if (roleSelect) {
            roleSelect.addEventListener("change", syncRegistrationRole);
            syncRegistrationRole();
        }
        registerForm.addEventListener("submit", async (event) => {
            event.preventDefault();
            if (!registerForm.reportValidity()) return;
            if (registerForm.elements.password.value !== registerForm.elements.confirmPassword.value) {
                setMessage(document.getElementById("register-message"), "The passwords do not match.", true);
                registerForm.elements.confirmPassword.focus();
                return;
            }
            const button = registerForm.querySelector("button[type='submit']");
            button.disabled = true;
            try {
                const data = await apiRequest("/auth/register", {
                    method: "POST",
                    body: JSON.stringify({
                        full_name: registerForm.elements.fullName.value,
                        email: registerForm.elements.email.value,
                        phone: registerForm.elements.phone ? registerForm.elements.phone.value : "",
                        password: registerForm.elements.password.value,
                        role: roleSelect ? roleSelect.value : "Farmer",
                        county: registerForm.elements.county ? registerForm.elements.county.value : "",
                        farm_location: registerForm.elements.farmLocation ? registerForm.elements.farmLocation.value : ""
                    })
                });
                setMessage(document.getElementById("register-message"), data.message || "Account created.", false);
                window.location.href = "login.html";
            } catch (error) {
                setMessage(document.getElementById("register-message"), error.message, true);
                button.disabled = false;
            }
        });
    }

    const signOut = document.getElementById("signOutButton");
    if (signOut) {
        signOut.hidden = !getAuthToken();
        signOut.addEventListener("click", () => {
            localStorage.removeItem(AUTH_TOKEN_KEY);
            localStorage.removeItem(AUTH_USER_KEY);
            window.location.href = "login.html";
        });
    }
}

async function loadBackendProducts() {
    const container = document.getElementById("product-container");
    if (!container) return;

    try {
        const data = await apiRequest("/products");
        const products = data.products || [];
        if (!products.length) return;

        container.replaceChildren();
        products.forEach((product) => {
            const card = document.createElement("article");
            card.className = "product-card";
            card.dataset.county = product.county || "";
            card.dataset.category = product.category || "";
            card.dataset.available = String(Number(product.quantity) > 0);

            if (product.image) {
                const image = document.createElement("img");
                image.src = product.image;
                image.alt = product.product_name;
                image.loading = "lazy";
                card.appendChild(image);
            }

            const content = document.createElement("div");
            content.className = "product-card-content";
            appendText(content, "h3", product.product_name);
            appendText(content, "p", `Price: KSh ${Number(product.price).toLocaleString("en-KE")}`);
            appendText(content, "p", `County: ${product.county || "Not provided"}`);
            appendText(content, "p", `Seller: ${product.farmer_name || "Farmer"}`);
            appendText(content, "p", `Available: ${product.quantity}`);

            const detailLink = document.createElement("a");
            detailLink.className = "details-btn";
            detailLink.textContent = "View details";
            detailLink.href = `product-details.html?backendProduct=${encodeURIComponent(product.product_id)}`;
            content.appendChild(detailLink);
            card.appendChild(content);
            container.appendChild(card);
        });
        filterProducts();
    } catch (error) {
        console.warn("Backend product listings unavailable:", error.message);
    }
}

async function loadBackendProductDetail() {
    const nameElement = document.getElementById("productName");
    if (!nameElement) return;
    const productId = new URLSearchParams(window.location.search).get("backendProduct");
    if (!productId) return;

    try {
        const data = await apiRequest(`/products/${productId}`);
        const product = data.product;
        nameElement.textContent = product.product_name;
        const fields = {
            productPrice: `KSh ${Number(product.price).toLocaleString("en-KE")}`,
            productCounty: product.county || "Not provided",
            productSeller: product.farmer_name || "Farmer",
            productPhone: product.farmer_phone || "Not provided",
            productType: product.category || "Farm produce",
            productDescription: product.description || "Contact the farmer for more information."
        };
        Object.entries(fields).forEach(([id, value]) => {
            const element = document.getElementById(id);
            if (element) element.textContent = value;
        });
        const image = document.getElementById("productImage");
        if (image && product.image) {
            image.src = product.image;
            image.alt = product.product_name;
        }
    } catch (error) {
        nameElement.textContent = "Product unavailable";
    }
}

function setupBackendFarmerForm() {
    const form = document.getElementById("farmerForm");
    if (!form) return;

    const authPrompt = document.getElementById("farmer-auth-required");
    const message = document.getElementById("success-message");
    const user = getAuthUser();
    if (authPrompt) authPrompt.hidden = Boolean(getAuthToken() && user && user.role === "Farmer");

    form.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (!form.reportValidity()) return;
        if (!getAuthToken()) {
            setMessage(message, "Sign in with a farmer account before publishing a listing.", true);
            return;
        }
        if (!user || user.role !== "Farmer") {
            setMessage(message, "This account is not registered as a farmer.", true);
            return;
        }

        const price = parsePrice(form.elements.productPrice.value);
        const quantity = Number(form.elements.productQuantity.value);
        if (!price || quantity < 0 || !Number.isInteger(quantity)) {
            setMessage(message, "Enter a valid price and quantity.", true);
            return;
        }

        const button = form.querySelector("button[type='submit']");
        button.disabled = true;
        try {
            let image = "";
            const file = form.elements.productImage.files[0];
            if (file) {
                if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 900 * 1024) {
                    throw new Error("Choose a JPG, PNG or WebP image under 900 KB.");
                }
                image = await new Promise((resolve, reject) => {
                    const reader = new FileReader();
                    reader.onload = () => resolve(reader.result);
                    reader.onerror = () => reject(new Error("The image could not be read."));
                    reader.readAsDataURL(file);
                });
            }

            const data = await apiRequest("/products", {
                method: "POST",
                body: JSON.stringify({
                    product_name: form.elements.productName.value,
                    category: form.elements.productType.value,
                    county: form.elements.farmerCounty.value,
                    description: form.elements.productDescription.value,
                    image,
                    price,
                    quantity
                })
            });
            form.reset();
            setMessage(message, data.message || "Your listing was published.", false);
        } catch (error) {
            setMessage(message, error.message, true);
        } finally {
            button.disabled = false;
        }
    });
}

async function loadBackendDashboard() {
    const list = document.getElementById("dashboard-listings");
    if (!list) return;
    const user = getAuthUser();
    if (!getAuthToken() || !user || user.role !== "Farmer") return;

    try {
        const data = await apiRequest("/products/mine");
        const products = data.products || [];
        const emptyState = document.getElementById("dashboard-empty-state");
        const authPrompt = document.getElementById("dashboard-auth-required");
        if (authPrompt) authPrompt.hidden = true;
        if (emptyState) emptyState.hidden = products.length > 0;

        const activeStat = document.getElementById("dash-active-listings");
        if (activeStat) activeStat.textContent = String(products.filter((product) => Number(product.quantity) > 0).length);

        list.replaceChildren();
        products.forEach((product) => {
            const item = document.createElement("article");
            item.className = "dashboard-listing";
            appendText(item, "h3", product.product_name);
            appendText(item, "p", `KSh ${Number(product.price).toLocaleString("en-KE")} · ${product.county} · ${product.quantity} available`);

            const editButton = document.createElement("button");
            editButton.type = "button";
            editButton.className = "button";
            editButton.textContent = "Edit price";
            editButton.addEventListener("click", async () => {
                const value = window.prompt("Update price", String(product.price));
                const nextPrice = value ? parsePrice(value) : 0;
                if (!nextPrice) return;
                try {
                    await apiRequest(`/products/${product.product_id}`, {
                        method: "PATCH",
                        body: JSON.stringify({ price: nextPrice })
                    });
                    await loadBackendDashboard();
                } catch (error) {
                    setMessage(document.getElementById("dashboard-message"), error.message, true);
                }
            });
            item.appendChild(editButton);

            const removeButton = document.createElement("button");
            removeButton.type = "button";
            removeButton.className = "button button-secondary";
            removeButton.textContent = "Remove listing";
            removeButton.addEventListener("click", async () => {
                if (!window.confirm(`Remove ${product.product_name}?`)) return;
                try {
                    await apiRequest(`/products/${product.product_id}`, { method: "DELETE" });
                    await loadBackendDashboard();
                } catch (error) {
                    setMessage(document.getElementById("dashboard-message"), error.message, true);
                }
            });
            item.appendChild(removeButton);
            list.appendChild(item);
        });
    } catch (error) {
        setMessage(document.getElementById("dashboard-message"), error.message, true);
    }
}

const COUNTY_NAMES = [
    "Baringo", "Bomet", "Bungoma", "Busia", "Elgeyo-Marakwet", "Embu",
    "Garissa", "Homa Bay", "Isiolo", "Kajiado", "Kakamega", "Kericho",
    "Kiambu", "Kilifi", "Kirinyaga", "Kisii", "Kisumu", "Kitui", "Kwale",
    "Laikipia", "Lamu", "Machakos", "Makueni", "Mandera", "Marsabit",
    "Meru", "Migori", "Mombasa", "Murang'a", "Nairobi", "Nakuru", "Nandi",
    "Narok", "Nyamira", "Nyandarua", "Nyeri", "Samburu", "Siaya",
    "Taita Taveta", "Tana River", "Tharaka Nithi", "Trans Nzoia", "Turkana",
    "Uasin Gishu", "Vihiga", "Wajir", "West Pokot"
];

const CATALOG_PRODUCTS = {
    maize: {
        name: "Premium Maize", price: "KSh 3,200 per bag", county: "Uasin Gishu",
        seller: "John Kiptoo", type: "Cereals", image: "images/maize 2.jpeg",
        description: "Clean, dry maize available from a farm in Uasin Gishu."
    },
    tomatoes: {
        name: "Fresh Tomatoes", price: "KSh 120 per kg", county: "Nakuru",
        seller: "Mary Wanjiru", type: "Vegetables", image: "images/tomatoes.jpeg",
        description: "Fresh tomatoes for households, hotels and food businesses."
    },
    avocado: {
        name: "Fresh Avocado", price: "KSh 15 per piece", county: "Murang'a",
        seller: "Peter Mwangi", type: "Fruits", image: "images/avocado.jpeg",
        description: "Fresh avocados supplied from farms in Murang'a."
    },
    milk: {
        name: "Fresh Milk", price: "KSh 65 per litre", county: "Nyandarua",
        seller: "Jane Njeri", type: "Animal Products", image: "images/milk.jpeg",
        description: "Fresh farm milk from Nyandarua. Contact the seller for availability."
    },
    potatoes: {
        name: "Fresh Potatoes", price: "KSh 2,500 per bag", county: "Meru",
        seller: "David Mutuma", type: "Vegetables", image: "images/potatoes.jpeg",
        description: "Quality potatoes harvested in Meru and ready for sale."
    },
    carrots: {
        name: "Fresh Carrots", price: "KSh 100 per kg", county: "Nyeri",
        seller: "Lucy Wambui", type: "Vegetables", image: "images/carrots.jpeg",
        description: "Freshly harvested carrots from Nyeri."
    },
    beans: {
        name: "Quality Beans", price: "KSh 180 per kg", county: "Embu",
        seller: "Samuel Kariuki", type: "Cereals", image: "images/beans.jpeg",
        description: "Clean beans harvested in Embu and ready for sale."
    },
    pineapples: {
        name: "Fresh Pineapples", price: "KSh 2,400 per crate", county: "Nandi",
        seller: "Peter Onderi", type: "Fruits", image: "images/painaples.jpg",
        description: "Pineapples supplied directly from Kenyan farms."
    },
    pigs: {
        name: "Healthy Pigs", price: "KSh 18,000 per pig (90 kg)", county: "Uasin Gishu",
        seller: "Samuel Kariuki", type: "Livestock", image: "images/pigs.jpg",
        description: "Farm-raised pigs. Contact the seller to confirm weight and availability."
    },
    sukuma: {
        name: "Fresh Sukuma Wiki", price: "KSh 1,500 per crate", county: "Kiambu",
        seller: "Andrew Kariuki", type: "Vegetables", image: "images/skumawiki.jpg",
        description: "Fresh sukuma wiki harvested from farms in Kiambu."
    },
    chicks: {
        name: "Healthy Chicks", price: "KSh 110 per chick", county: "Nandi",
        seller: "Samuel Korir", type: "Livestock", image: "images/chicks.jpg",
        description: "Chicks available from a farmer in Nandi County."
    },
    bananas: {
        name: "Fresh Bananas", price: "KSh 66,000 per pickup", county: "Embu",
        seller: "Karanja Wainaina", type: "Fruits", image: "images/bananas.jpg",
        description: "Bananas from Embu, suitable for wholesale buyers."
    },
    cabbages: {
        name: "Fresh Cabbages", price: "KSh 10,000 per bag", county: "Nakuru",
        seller: "Antony Kimau", type: "Vegetables", image: "images/cabbages.jpg",
        description: "Fresh cabbages harvested in Nakuru and ready for sale."
    },
    "sweet-potatoes": {
        name: "Sweet Potatoes", price: "KSh 5,000 per bag", county: "Kisii",
        seller: "Antony Too", type: "Vegetables", image: "images/sweet potatoes.jpg",
        description: "Fresh sweet potatoes supplied by a Kenyan farmer."
    }
};

function readFarmerProducts() {
    try {
        const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
        return Array.isArray(saved) ? saved : [];
    } catch (error) {
        return [];
    }
}

function writeFarmerProducts(products) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(products));
}

function setMessage(element, message, isError) {
    if (!element) return;
    element.textContent = message;
    element.classList.toggle("is-error", Boolean(isError));
    element.hidden = false;
}

function normalizeKenyanPhone(phone) {
    const digits = String(phone || "").replace(/\D/g, "");
    let international = digits;

    if (digits.length === 10 && /^(07|01)/.test(digits)) {
        international = `254${digits.slice(1)}`;
    } else if (digits.length === 9 && /^[17]/.test(digits)) {
        international = `254${digits}`;
    }

    return /^254[17]\d{8}$/.test(international) ? international : "";
}

function appendText(parent, tagName, text, className) {
    const element = document.createElement(tagName);
    element.textContent = text;
    if (className) element.className = className;
    parent.appendChild(element);
    return element;
}

function createFarmerProductCard(product) {
    const card = document.createElement("article");
    card.className = "product-card";
    card.dataset.county = product.county || "";
    card.dataset.category = product.productType || "";
    card.dataset.available = product.status === "inactive" ? "false" : "true";

    const image = document.createElement("img");
    image.src = product.image;
    image.alt = product.productName ? `${product.productName} from ${product.county}` : "Farmer product";
    image.loading = "lazy";
    card.appendChild(image);

    const content = document.createElement("div");
    content.className = "product-card-content";
    appendText(content, "h3", product.productName || "Farm product");
    appendText(content, "p", `Price: ${product.price || "Contact seller"}`);
    appendText(content, "p", `County: ${product.county || "Not provided"}`);
    appendText(content, "p", `Seller: ${product.farmerName || "Farmer"}`);
    if (product.productType) appendText(content, "p", `Type: ${product.productType}`);

    const detailLink = document.createElement("a");
    detailLink.className = "details-btn";
    detailLink.textContent = "View details";
    detailLink.href = `product-details.html?farmerProduct=${encodeURIComponent(product.id)}`;
    content.appendChild(detailLink);
    card.appendChild(content);

    return card;
}

function renderFarmerProducts() {
    const container = document.getElementById("product-container");
    if (!container) return;

    const products = readFarmerProducts();
    products.forEach((product) => container.appendChild(createFarmerProductCard(product)));

    let emptyState = document.getElementById("product-empty-state");
    if (!emptyState) {
        emptyState = document.createElement("p");
        emptyState.id = "product-empty-state";
        emptyState.className = "empty-state";
        emptyState.setAttribute("role", "status");
        container.after(emptyState);
    }

    filterProducts();
}

function filterProducts() {
    const container = document.getElementById("product-container");
    const search = document.getElementById("searchInput");
    const countySelect = document.getElementById("countyFilter");
    if (!container || !search || !countySelect) return;

    const query = search.value.trim().toLocaleLowerCase();
    const county = countySelect.value;
    const categorySelect = document.getElementById("categoryFilter");
    const priceSelect = document.getElementById("priceFilter");
    const availabilitySelect = document.getElementById("availabilityFilter");
    const category = categorySelect ? categorySelect.value : "all";
    const priceBand = priceSelect ? priceSelect.value : "all";
    const availability = availabilitySelect ? availabilitySelect.value : "all";
    const cards = [...container.querySelectorAll(".product-card")];
    let visibleCount = 0;

    cards.forEach((card) => {
        const countyMatch = county === "all" || card.dataset.county === county;
        const searchMatch = card.textContent.toLocaleLowerCase().includes(query);
        const categoryMatch = category === "all" ||
            card.dataset.category === category ||
            card.textContent.toLocaleLowerCase().includes(category.toLocaleLowerCase());
        const priceText = card.textContent.match(/KSh[\s]*([\d,]+)/i);
        const price = priceText ? Number(priceText[1].replace(/,/g, "")) : 0;
        const priceMatch =
            priceBand === "all" ||
            (priceBand === "under1000" && price < 1000) ||
            (priceBand === "1000to5000" && price >= 1000 && price <= 5000) ||
            (priceBand === "above5000" && price > 5000);
        const availabilityMatch = availability === "all" || card.dataset.available !== "false";
        const visible = countyMatch && searchMatch && categoryMatch && priceMatch && availabilityMatch;
        card.hidden = !visible;
        if (visible) visibleCount += 1;
    });

    const emptyState = document.getElementById("product-empty-state");
    if (emptyState) {
        emptyState.hidden = visibleCount > 0;
        emptyState.textContent = cards.length
            ? "No products match your search. Try a different product name or county."
            : "There are no farmer listings yet. Be the first to list your produce.";
    }
}

function renderProductDetails() {
    const nameElement = document.getElementById("productName");
    if (!nameElement) return;

    const params = new URLSearchParams(window.location.search);
    const productKey = params.get("product");
    const farmerProductId = params.get("farmerProduct");
    let product = productKey ? CATALOG_PRODUCTS[productKey] : null;

    if (!product && farmerProductId !== null) {
        const farmerProducts = readFarmerProducts();
        product = farmerProducts.find((item) => String(item.id) === farmerProductId);
        if (!product && /^\d+$/.test(farmerProductId)) {
            product = farmerProducts[Number(farmerProductId)];
        }
        if (product) {
            product = {
                name: product.productName,
                price: product.price,
                county: product.county,
                seller: product.farmerName,
                phone: product.phone,
                hasWhatsApp: product.hasWhatsApp === true,
                type: product.productType,
                image: product.image,
                description: product.description
            };
        }
    }

    if (!product) {
        nameElement.textContent = "Product not found";
        const description = document.getElementById("productDescription");
        if (description) description.textContent = "This listing may have been removed. Browse the products page to see current listings.";
        ["productPrice", "productCounty", "productSeller", "productPhone", "productType"].forEach((id) => {
            const element = document.getElementById(id);
            if (element) {
                const row = element.closest("div") || element.closest("p");
                if (row) row.hidden = true;
            }
        });
        ["callSeller", "whatsappSeller"].forEach((id) => {
            const link = document.getElementById(id);
            if (link) link.hidden = true;
        });
        return;
    }

    const image = document.getElementById("productImage");
    if (image) {
        image.src = product.image || "images/vegetables.jpg";
        image.alt = product.name || "Farm product";
    }
    nameElement.textContent = product.name || "Farm product";
    document.getElementById("productPrice").textContent = product.price || "Contact seller";
    document.getElementById("productCounty").textContent = product.county || "Not provided";
    document.getElementById("productSeller").textContent = product.seller || "Farmer";
    document.getElementById("productType").textContent = product.type || "Not provided";
    document.getElementById("productDescription").textContent = product.description || "Contact the farmer for more information about this product.";

    const phone = String(product.phone || "").trim();
    const phoneElement = document.getElementById("productPhone");
    const callLink = document.getElementById("callSeller");
    const whatsappLink = document.getElementById("whatsappSeller");
    if (phone && phone.replace(/\D/g, "").length >= 9) {
        phoneElement.textContent = phone;
        callLink.href = `tel:${phone.replace(/[^\d+]/g, "")}`;
        const whatsappNumber = product.hasWhatsApp === true ? normalizeKenyanPhone(phone) : "";
        if (whatsappNumber) {
            const message = encodeURIComponent(`Hello ${product.seller || ""}, I am interested in ${product.name || "your product"} on Shamba Kenya Link.`);
            whatsappLink.href = `https://wa.me/${whatsappNumber}?text=${message}`;
            whatsappLink.target = "_blank";
            whatsappLink.rel = "noopener noreferrer";
        } else {
            whatsappLink.hidden = true;
        }
    } else {
        phoneElement.textContent = "Not provided";
        callLink.hidden = true;
        whatsappLink.hidden = true;
    }
}

function handleFarmerForm() {
    const form = document.getElementById("farmerForm");
    if (!form) return;
    form.hidden = false;

    const message = document.getElementById("success-message");
    form.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (!form.reportValidity()) return;

        const phone = normalizeKenyanPhone(form.elements.farmerPhone.value);
        if (!phone) {
            setMessage(message, "Enter a valid Kenyan mobile number, such as 0712 345 678.", true);
            form.elements.farmerPhone.focus();
            return;
        }

        const imageFile = form.elements.productImage.files[0];
        if (!imageFile || !imageFile.type.startsWith("image/")) {
            setMessage(message, "Choose an image file for your product.", true);
            return;
        }
        if (imageFile.size > 900 * 1024) {
            setMessage(message, "Choose an image under 900 KB so the listing can be saved in this browser.", true);
            return;
        }

        const reader = new FileReader();
        reader.onerror = () => setMessage(message, "The image could not be read. Please choose another file.", true);
        reader.onload = () => {
            const product = {
                id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
                farmerName: form.elements.farmerName.value.trim(),
                phone: form.elements.farmerPhone.value.trim(),
                hasWhatsApp: form.elements.hasWhatsApp.checked,
                contactConsent: form.elements.contactConsent.checked,
                contactConsentAt: new Date().toISOString(),
                county: form.elements.farmerCounty.value,
                productName: form.elements.productName.value.trim(),
                productType: form.elements.productType.value,
                price: form.elements.productPrice.value.trim(),
                description: form.elements.productDescription.value.trim(),
                image: reader.result
            };

            try {
                const products = readFarmerProducts();
                products.push(product);
                writeFarmerProducts(products);
                form.reset();
                setMessage(message, "Your listing is saved in this browser and is now visible on the Products page.", false);
            } catch (error) {
                setMessage(message, "This browser could not save the listing. Remove older listings or choose a smaller image and try again.", true);
            }
        };
        reader.readAsDataURL(imageFile);
    });
}

function handlePreviewOnlyForms() {
    const loginForm = document.getElementById("loginForm");
    const registerForm = document.getElementById("registerForm");
    if (loginForm) loginForm.hidden = true;
    if (registerForm) registerForm.hidden = true;
    const notice = document.getElementById("preview-auth-notice");
    if (notice) notice.hidden = false;
}

function renderDashboard() {
    const list = document.getElementById("dashboard-listings");
    if (!list) return;

    const products = readFarmerProducts();
    const emptyState = document.getElementById("dashboard-empty-state");
    emptyState.hidden = products.length > 0;
    const activeStat = document.getElementById("dash-active-listings");
    if (activeStat) activeStat.textContent = String(products.length);
    const trustStat = document.getElementById("dash-trust-score");
    if (trustStat) trustStat.textContent = "Unrated";
    list.replaceChildren();

    products.forEach((product) => {
        const item = document.createElement("article");
        item.className = "dashboard-listing";
        appendText(item, "h3", product.productName || "Farm product");
        appendText(item, "p", `${product.price || "Price not provided"} · ${product.county || "County not provided"}`);

        const editButton = document.createElement("button");
        editButton.type = "button";
        editButton.className = "button";
        editButton.textContent = "Edit price";
        editButton.addEventListener("click", () => {
            const price = window.prompt("Update price and unit", product.price || "");
            if (!price || !price.trim()) return;
            const updated = readFarmerProducts().map((saved) =>
                String(saved.id) === String(product.id) ? { ...saved, price: price.trim() } : saved
            );
            try {
                writeFarmerProducts(updated);
                renderDashboard();
            } catch (error) {
                setMessage(document.getElementById("dashboard-message"), "This browser could not update the listing.", true);
            }
        });
        item.appendChild(editButton);

        const removeButton = document.createElement("button");
        removeButton.type = "button";
        removeButton.className = "button button-secondary";
        removeButton.textContent = "Remove listing";
        removeButton.addEventListener("click", () => {
            const remaining = readFarmerProducts().filter((saved) => String(saved.id) !== String(product.id));
            try {
                writeFarmerProducts(remaining);
                renderDashboard();
            } catch (error) {
                setMessage(document.getElementById("dashboard-message"), "This browser could not update your listings.", true);
            }
        });
        item.appendChild(removeButton);
        list.appendChild(item);
    });
}

const CART_KEY = "shambaCart";

function readCart() {
    try {
        const cart = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
        return Array.isArray(cart) ? cart : [];
    } catch (error) {
        return [];
    }
}

function writeCart(cart) {
    localStorage.setItem(CART_KEY, JSON.stringify(cart));
    updateCartCount();
}

function updateCartCount() {
    const count = readCart().reduce((sum, item) => sum + Number(item.quantity || 1), 0);
    document.querySelectorAll("#cart-count").forEach((element) => {
        element.textContent = String(count);
    });
    if (getAuthToken()) {
        apiRequest("/cart")
            .then((data) => {
                document.querySelectorAll("#cart-count").forEach((element) => {
                    element.textContent = String(data.item_count || 0);
                });
            })
            .catch(() => {});
    }
}

function parsePrice(priceText) {
    const match = String(priceText || "").match(/([\d,]+)/);
    return match ? Number(match[1].replace(/,/g, "")) : 0;
}

function addToCart(product) {
    const cart = readCart();
    const existing = cart.find((item) => item.id === product.id);
    if (existing) existing.quantity = Number(existing.quantity || 1) + 1;
    else cart.push({ ...product, quantity: 1 });
    writeCart(cart);
  const pid = Number(product && (product.product_id || product.id));
  if (Number.isInteger(pid) && pid > 0 && typeof apiRequest === "function") {
    apiRequest("/cart/items", {
      method: "POST",
      body: JSON.stringify({ product_id: pid, quantity: 1 })
    }).catch(() => {});
  }
}

function setupCartButton() {
    const button = document.getElementById("addToCart");
    if (!button) return;
    button.addEventListener("click", () => {
        const params = new URLSearchParams(window.location.search);
        const backendProductId = params.get("backendProduct");
        const productKey = params.get("product");
        const farmerId = params.get("farmerProduct");
        if (backendProductId) {
            apiRequest(`/products/${backendProductId}`)
                .then((data) => {
                    const product = data.product;
                    addToCart({
                        id: product.product_id,
                        name: product.product_name,
                        price: `KSh ${Number(product.price).toLocaleString("en-KE")}`,
                        county: product.county,
                        seller: product.farmer_name,
                        image: product.image
                    });
                    button.textContent = "Added to cart";
                    setTimeout(() => { button.textContent = "Add to cart"; }, 1400);
                })
                .catch((error) => {
                    setMessage(document.getElementById("productMessage"), error.message, true);
                });
            return;
        }
        let product = productKey ? CATALOG_PRODUCTS[productKey] : null;
        if (!product && farmerId) {
            const saved = readFarmerProducts().find((item) => String(item.id) === farmerId);
            if (saved) {
                product = { id: saved.id, name: saved.productName, price: saved.price, county: saved.county, seller: saved.farmerName, image: saved.image };
            }
        }
        if (!product) return;
        addToCart({ id: productKey || farmerId, name: product.name, price: product.price, county: product.county, seller: product.seller, image: product.image });
        button.textContent = "Added to cart";
        setTimeout(() => { button.textContent = "Add to cart"; }, 1400);
    });
}

function renderCheckout() {
    const list = document.getElementById("checkout-items");
    if (!list) return;
    const cart = readCart();
    const totalElement = document.getElementById("checkout-total");
    list.replaceChildren();
    let total = 0;
    cart.forEach((item) => {
        const row = document.createElement("div");
        row.className = "cart-drawer-item";
        appendText(row, "span", `${item.name} × ${item.quantity}`);
        const lineTotal = parsePrice(item.price) * Number(item.quantity || 1);
        total += lineTotal;
        appendText(row, "strong", `KSh ${lineTotal.toLocaleString("en-KE")}`);
        list.appendChild(row);
    });
    if (!cart.length) appendText(list, "p", "Your cart is empty.");
    if (totalElement) totalElement.textContent = `KSh ${total.toLocaleString("en-KE")}`;
}

function setupCheckoutForm() {
    const form = document.getElementById("checkout-form");
    if (!form) return;
    renderCheckout();
    form.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (!form.reportValidity()) return;
        if (!readCart().length) {
            setMessage(document.getElementById("checkout-message"), "Add at least one product before checkout.", true);
            return;
        }
        if (!getAuthToken()) {
            setMessage(document.getElementById("checkout-message"), "Sign in as a buyer before placing an order.", true);
            return;
        }

        const button = form.querySelector("button[type='submit']");
        button.disabled = true;
        try {
            for (const item of readCart()) {
                if (/^\d+$/.test(String(item.id))) {
                    await apiRequest("/cart/items", {
                        method: "POST",
                        body: JSON.stringify({ product_id: Number(item.id), quantity: Number(item.quantity || 1) })
                    });
                }
            }

            const paymentValue = form.elements.payment.value;
            const paymentMethod = paymentValue === "M-PESA" ? "M-Pesa" : "Cash on Delivery";
            const data = await apiRequest("/orders/checkout", {
                method: "POST",
                body: JSON.stringify({
                    full_name: form.elements.customerName.value,
                    phone: form.elements.customerPhone.value,
                    county: form.elements.county.value,
                    address: form.elements.deliveryAddress.value,
                    delivery_method: form.elements.delivery.value === "Express" ? "Express" : "Standard",
                    payment_method: paymentMethod
                })
            });

            const order = {
                id: data.order_id,
                total: data.total_amount,
                status: "Pending",
                payment: paymentMethod,
                paymentState: "Pending",
                createdAt: new Date().toISOString()
            };
            localStorage.setItem("shambaLatestOrder", JSON.stringify(order));
            writeCart([]);

            if (paymentMethod === "M-Pesa") {
                try {
                    await apiRequest("/payments/mpesa/stk-push", {
                        method: "POST",
                        body: JSON.stringify({
                            order_id: data.order_id,
                            phone: form.elements.customerPhone.value
                        })
                    });
                    order.paymentState = "M-Pesa prompt sent";
                } catch (paymentError) {
                    order.paymentState = "M-Pesa unavailable";
                    order.paymentError = paymentError.message;
                }
                localStorage.setItem("shambaLatestOrder", JSON.stringify(order));
            }
            window.location.href = `tracking.html?order=${encodeURIComponent(order.id)}`;
        } catch (error) {
            setMessage(document.getElementById("checkout-message"), error.message, true);
            button.disabled = false;
        }
    });
}

function renderOrderTracking() {
    const root = document.getElementById("tracking-root");
    if (!root) return;
    let order = null;
    try { order = JSON.parse(localStorage.getItem("shambaLatestOrder") || "null"); } catch (error) {}
    const params = new URLSearchParams(window.location.search);
    const orderId = params.get("order") || (order && order.id) || "No order";
    const heading = document.getElementById("tracking-order");
    if (heading) heading.textContent = `Order ${orderId}`;
    const payment = document.getElementById("tracking-payment");
    if (!payment) return;

    if (!getAuthToken() || !/^\d+$/.test(String(orderId))) {
        payment.textContent = order
            ? `${order.paymentState}: ${order.payment}. No money has been collected in this preview.`
            : "Payment status unavailable. Complete checkout to create an order.";
        return;
    }

    apiRequest(`/orders/${orderId}`)
        .then((data) => {
            const liveOrder = data.order;
            heading.textContent = `Order ${liveOrder.order_id}`;
            const latestOrder = (() => {
                try { return JSON.parse(localStorage.getItem("shambaLatestOrder") || "null"); }
                catch (error) { return null; }
            })();
            const pendingMessage = latestOrder && latestOrder.paymentError
                ? ` ${latestOrder.paymentError}`
                : "";
            payment.textContent = `${liveOrder.payment_status || "Pending"}: ${liveOrder.payment_method || "Payment"}. Order status: ${liveOrder.status}.${pendingMessage}`;
            const steps = document.querySelectorAll(".tracker-step");
            const statusIndex = {
                Pending: 0,
                Confirmed: 1,
                Shipped: 4,
                Delivered: 5,
                Cancelled: 0
            };
            const activeIndex = statusIndex[liveOrder.status] ?? 0;
            steps.forEach((step, index) => step.classList.toggle("active", index <= activeIndex));

            if (liveOrder.payment_method === "M-Pesa") {
                const refreshPaymentStatus = () => {
                    apiRequest(`/payments/mpesa/status/${orderId}`)
                        .then((paymentData) => {
                        payment.textContent =
                            `${paymentData.payment_status}: ${paymentData.payment_method}. ` +
                            `Order status: ${liveOrder.status}.`;
                            if (["Paid", "Failed"].includes(paymentData.payment_status)) {
                                clearInterval(paymentStatusTimer);
                            }
                        })
                        .catch(() => {});
                };
                const paymentStatusTimer = setInterval(refreshPaymentStatus, 10000);
                refreshPaymentStatus();
            }
        })
        .catch((error) => {
            payment.textContent = error.message;
        });
}

window.createFarmerProductCard = createFarmerProductCard;
window.filterProducts = filterProducts;
window.setShambaMessage = setMessage;
window.normalizeShambaPhone = normalizeKenyanPhone;
window.appendShambaText = appendText;
window.setMessage = setMessage;
window.normalizeKenyanPhone = normalizeKenyanPhone;
window.appendText = appendText;
window.renderLocalFarmerProducts = renderFarmerProducts;
window.renderLocalProductDetails = renderProductDetails;
window.handleLocalFarmerForm = handleFarmerForm;
window.handleLocalPreviewForms = handlePreviewOnlyForms;
window.renderLocalDashboard = renderDashboard;

document.addEventListener("DOMContentLoaded", () => {
    const farmerCounty = document.getElementById("farmerCounty");
    if (farmerCounty) {
        farmerCounty.replaceChildren(new Option("Select county", ""));
        COUNTY_NAMES.forEach((county) => farmerCounty.add(new Option(county, county)));
    }

    const countyFilter = document.getElementById("countyFilter");
    if (countyFilter) {
        const currentValue = countyFilter.value || "all";
        countyFilter.replaceChildren(new Option("All counties", "all"));
        COUNTY_NAMES.forEach((county) => countyFilter.add(new Option(county, county)));
        countyFilter.value = COUNTY_NAMES.includes(currentValue) ? currentValue : "all";
        countyFilter.addEventListener("change", filterProducts);
    }

    const searchInput = document.getElementById("searchInput");
    if (searchInput) searchInput.addEventListener("input", filterProducts);
    ["categoryFilter", "priceFilter", "availabilityFilter"].forEach((id) => {
        const filter = document.getElementById(id);
        if (filter) filter.addEventListener("change", filterProducts);
    });

    document.querySelectorAll(".products-page .product-card").forEach((card) => {
        card.dataset.available = "true";
        const title = card.querySelector("h3")?.textContent || "";
        const categoryMap = [
            ["milk", "Animal Products"], ["pig", "Livestock"], ["chick", "Livestock"],
            ["maize", "Cereals"], ["bean", "Cereals"], ["tomato", "Vegetables"],
            ["carrot", "Vegetables"], ["potato", "Vegetables"], ["cabbage", "Vegetables"],
            ["sukuma", "Vegetables"], ["avocado", "Fruits"], ["banana", "Fruits"],
            ["pineapple", "Fruits"], ["sweet potato", "Vegetables"]
        ];
        const match = categoryMap.find(([key]) => title.toLocaleLowerCase().includes(key));
        card.dataset.category = match ? match[1] : "";
        const badge = document.createElement("span");
        badge.className = "availability-badge";
        badge.textContent = "Available";
        card.appendChild(badge);
    });

    updateCartCount();
    setupBackendAuth();
    setupBackendFarmerForm();
    loadBackendDashboard();
    loadBackendProducts();
    loadBackendProductDetail();
    setupCartButton();
    setupCheckoutForm();
    renderOrderTracking();

    if (window.SHAMBA_SUPABASE_CLIENT) {
        window.startShambaSupabase(window.SHAMBA_SUPABASE_CLIENT);
        return;
    }

    if (window.SHAMBA_BACKEND_API_ENABLED) return;

    renderFarmerProducts();
    renderProductDetails();
    handleFarmerForm();
    handlePreviewOnlyForms();
    renderDashboard();
});
