"use strict";

(function () {
    const TABLE = "products";
    const IMAGE_BUCKET = "product-images";
    const MAX_IMAGE_SIZE = 900 * 1024;

    function mapProductRow(row, client) {
        const image = client.storage.from(IMAGE_BUCKET).getPublicUrl(row.image_path).data.publicUrl;
        return {
            id: row.id,
            farmerName: row.seller_name,
            phone: `+${row.phone}`,
            hasWhatsApp: row.has_whatsapp === true,
            county: row.county,
            productName: row.product_name,
            productType: row.product_type,
            price: row.price,
            description: row.description || "",
            image,
            status: row.status,
            imagePath: row.image_path
        };
    }

    function showLivePageState(client) {
        document.documentElement.dataset.dataMode = "live";
        const banner = document.querySelector(".preview-banner");
        if (banner) banner.remove();

        const productsIntro = document.getElementById("products-intro");
        if (productsIntro) {
            productsIntro.textContent = "Browse current listings by product or county. Confirm availability and final prices with each seller.";
        }

        const heroCopy = document.getElementById("hero-copy");
        if (heroCopy) {
            heroCopy.textContent = "Browse farm listings by product or county. Check the details, then contact the seller by phone or WhatsApp when available.";
        }

        const sellerToolsCopy = document.getElementById("seller-tools-copy");
        if (sellerToolsCopy) sellerToolsCopy.textContent = "Manage your listings from a farmer account";

        const featuredHeading = document.querySelector(".home-page .featured-products .section-heading h2");
        if (featuredHeading) featuredHeading.textContent = "Explore product categories";

        const featuredIntro = document.querySelector(".home-page .featured-products .section-heading p");
        if (featuredIntro) featuredIntro.textContent = "Choose a category to browse current listings and contact the seller.";

        const farmerNote = document.getElementById("farmer-data-note");
        if (farmerNote) {
            farmerNote.textContent = "Your listing will be reviewed before it appears to buyers. Your number is shared only with your consent.";
        }

        const dashboardLink = document.querySelector(".dashboard-link a");
        if (dashboardLink) dashboardLink.textContent = "Manage my online listings";

        const dashboardNote = document.getElementById("dashboard-data-note");
        if (dashboardNote) {
            dashboardNote.textContent = "Listings are stored online. New listings appear to buyers after review.";
        }

        const aboutPreviewCopy = document.getElementById("about-preview-copy");
        if (aboutPreviewCopy) {
            aboutPreviewCopy.textContent = "Published listings are shared online after review. Sellers choose whether their number supports WhatsApp and consent before it is shown to buyers.";
        }

        const aboutLaunchStatus = document.getElementById("about-launch-status");
        if (aboutLaunchStatus) {
            aboutLaunchStatus.textContent = "The marketplace uses shared listings, farmer accounts and moderated publication. Buyers can call a seller or use WhatsApp when it is available.";
        }

        document.querySelectorAll("#preview-auth-notice").forEach((notice) => {
            notice.hidden = true;
        });
        document.querySelectorAll("#loginForm, #registerForm").forEach((form) => {
            form.hidden = false;
        });
    }

    function showBackendSetupError(error) {
        let note = document.querySelector(".preview-banner, .backend-setup-note");
        if (!note) {
            note = document.createElement("p");
            note.className = "backend-setup-note";
            const main = document.querySelector("main");
            if (main) main.prepend(note);
        }
        if (note) {
            note.textContent = "The shared listings service is not ready yet. Check supabase-config.js and run supabase-setup.sql. This page is showing the local preview.";
        }
        console.error("Shamba Link backend setup:", error.message || error);

        window.renderLocalFarmerProducts();
        window.renderLocalProductDetails();
        window.handleLocalFarmerForm();
        window.handleLocalPreviewForms();
        window.renderLocalDashboard();
    }

    async function readSignedInUser(client) {
        const { data, error } = await client.auth.getUser();
        if (error) return null;
        return data.user || null;
    }

    function setLiveProductDetails(product) {
        const image = document.getElementById("productImage");
        const name = document.getElementById("productName");
        if (!name) return;

        if (!product) {
            name.textContent = "Listing unavailable";
            const description = document.getElementById("productDescription");
            if (description) description.textContent = "This listing may have been removed or is waiting for review.";
            ["productPrice", "productCounty", "productSeller", "productPhone", "productType"].forEach((id) => {
                const field = document.getElementById(id);
                if (field) {
                    const row = field.closest("div");
                    if (row) row.hidden = true;
                }
            });
            ["callSeller", "whatsappSeller"].forEach((id) => {
                const link = document.getElementById(id);
                if (link) link.hidden = true;
            });
            return;
        }

        if (image) {
            image.src = product.image;
            image.alt = `${product.productName} from ${product.county}`;
        }
        name.textContent = product.productName;
        document.getElementById("productPrice").textContent = product.price;
        document.getElementById("productCounty").textContent = product.county;
        document.getElementById("productSeller").textContent = product.farmerName;
        document.getElementById("productType").textContent = product.productType;
        document.getElementById("productDescription").textContent = product.description || "Contact the farmer for more information.";

        const phone = window.normalizeShambaPhone(product.phone);
        const phoneElement = document.getElementById("productPhone");
        const callLink = document.getElementById("callSeller");
        const whatsappLink = document.getElementById("whatsappSeller");
        if (!phone) {
            phoneElement.textContent = "Not provided";
            callLink.hidden = true;
            whatsappLink.hidden = true;
            return;
        }

        phoneElement.textContent = `+${phone}`;
        callLink.href = `tel:+${phone}`;
        callLink.hidden = false;
        if (product.hasWhatsApp) {
            const message = encodeURIComponent(`Hello ${product.farmerName}, I am interested in ${product.productName} on Shamba Kenya Link.`);
            whatsappLink.href = `https://wa.me/${phone}?text=${message}`;
            whatsappLink.target = "_blank";
            whatsappLink.rel = "noopener noreferrer";
            whatsappLink.hidden = false;
        } else {
            whatsappLink.hidden = true;
        }
    }

    async function loadLiveProducts(client) {
        const container = document.getElementById("product-container");
        if (!container) return;

        const emptyState = document.getElementById("product-empty-state") || document.createElement("p");
        emptyState.id = "product-empty-state";
        emptyState.className = "empty-state";
        emptyState.setAttribute("role", "status");
        if (!emptyState.isConnected) container.after(emptyState);

        const { data, error } = await client
            .from(TABLE)
            .select("*")
            .eq("status", "active")
            .order("created_at", { ascending: false });

        container.replaceChildren();
        if (error) {
            emptyState.hidden = false;
            emptyState.textContent = "Listings could not be loaded right now. Please refresh and try again.";
            console.error("Could not load product listings:", error.message);
            return;
        }

        (data || []).forEach((row) => {
            container.appendChild(window.createFarmerProductCard(mapProductRow(row, client)));
        });
        emptyState.hidden = Boolean(data && data.length);
        emptyState.textContent = "No approved listings yet. Please check again soon.";
        if (typeof window.filterProducts === "function") window.filterProducts();
    }

    async function loadLiveProductDetail(client) {
        const params = new URLSearchParams(window.location.search);
        const id = params.get("farmerProduct");
        if (!id) {
            if (typeof window.renderLocalProductDetails === "function") {
                window.renderLocalProductDetails();
            }
            return;
        }

        const { data, error } = await client.from(TABLE).select("*").eq("id", id).maybeSingle();
        if (error) {
            setLiveProductDetails(null);
            return;
        }
        setLiveProductDetails(data ? mapProductRow(data, client) : null);
    }

    function setupLiveFarmerForm(client) {
        const form = document.getElementById("farmerForm");
        if (!form) return;
        const message = document.getElementById("success-message");
        const authPrompt = document.getElementById("farmer-auth-required");

        if (authPrompt) authPrompt.hidden = false;
        form.hidden = false;

        readSignedInUser(client).then((user) => {
            if (authPrompt) authPrompt.hidden = Boolean(user);
        });

        form.addEventListener("submit", async (event) => {
            event.preventDefault();
            if (!form.reportValidity()) return;

            const user = await readSignedInUser(client);
            if (!user) {
                if (authPrompt) authPrompt.hidden = false;
                setMessage(message, "Sign in with a farmer account before publishing a listing.", true);
                return;
            }

            const normalizedPhone = normalizeKenyanPhone(form.elements.farmerPhone.value);
            if (!normalizedPhone) {
                setMessage(message, "Enter a valid Kenyan mobile number, such as 0712 345 678.", true);
                form.elements.farmerPhone.focus();
                return;
            }

            const file = form.elements.productImage.files[0];
            const supportedTypes = ["image/jpeg", "image/png", "image/webp"];
            if (!file || !supportedTypes.includes(file.type) || file.size > MAX_IMAGE_SIZE) {
                setMessage(message, "Choose a JPG, PNG or WebP image under 900 KB.", true);
                return;
            }

            const button = form.querySelector("button[type='submit']");
            button.disabled = true;
            button.textContent = "Submitting…";
            setMessage(message, "Uploading your listing…", false);

            const extension = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
            const imagePath = `${user.id}/${crypto.randomUUID()}.${extension}`;
            const { error: uploadError } = await client.storage
                .from(IMAGE_BUCKET)
                .upload(imagePath, file, { contentType: file.type, upsert: false });

            if (uploadError) {
                setMessage(message, "The image could not be uploaded. Please try again.", true);
                button.disabled = false;
                button.textContent = "Register Produce";
                return;
            }

            const { error: insertError } = await client.from(TABLE).insert({
                seller_id: user.id,
                seller_name: form.elements.farmerName.value.trim(),
                product_name: form.elements.productName.value.trim(),
                product_type: form.elements.productType.value,
                price: form.elements.productPrice.value.trim(),
                county: form.elements.farmerCounty.value,
                description: form.elements.productDescription.value.trim(),
                phone: normalizedPhone,
                has_whatsapp: form.elements.hasWhatsApp.checked,
                contact_consent_at: new Date().toISOString(),
                image_path: imagePath,
                status: "pending"
            });

            if (insertError) {
                await client.storage.from(IMAGE_BUCKET).remove([imagePath]);
                setMessage(message, "The listing could not be saved. Check your details and try again.", true);
            } else {
                form.reset();
                setMessage(message, "Your listing was submitted for review. It will appear to buyers after approval.", false);
            }

            button.disabled = false;
            button.textContent = "Register Produce";
        });
    }

    function setupAuthentication(client) {
        const loginForm = document.getElementById("loginForm");
        const registerForm = document.getElementById("registerForm");
        const showResetButton = document.getElementById("showPasswordReset");
        const resetRequestForm = document.getElementById("passwordResetRequestForm");
        const setNewPasswordForm = document.getElementById("setNewPasswordForm");
        const signOut = document.getElementById("signOutButton");
        const providerGroup = document.getElementById("auth-providers");
        const authDivider = document.getElementById("auth-divider");
        const authMessage = document.getElementById(loginForm ? "login-message" : "register-message");

        if (providerGroup) {
            providerGroup.hidden = false;
            providerGroup.querySelectorAll("[data-auth-provider]").forEach((button) => {
                button.addEventListener("click", async () => {
                    const provider = button.dataset.authProvider;
                    const providerName = provider === "google" ? "Google" : "Apple";
                    button.disabled = true;
                    setMessage(authMessage, `Connecting to ${providerName}...`, false);

                    try {
                        const redirectTo = new URL("dashboard.html", window.location.href).href;
                        const { error } = await client.auth.signInWithOAuth({
                            provider,
                            options: { redirectTo }
                        });

                        if (error) {
                            console.error(`Shamba Link ${providerName} sign-in error:`, error.message);
                            setMessage(authMessage, `${providerName} sign-in could not be started. Try again or use your email and password.`, true);
                            button.disabled = false;
                        }
                    } catch (error) {
                        console.error(`Shamba Link ${providerName} sign-in error:`, error);
                        setMessage(authMessage, `${providerName} sign-in could not be started. Check your connection and try again.`, true);
                        button.disabled = false;
                    }
                });
            });
        }
        if (authDivider) authDivider.hidden = false;

        if (showResetButton && resetRequestForm) {
            showResetButton.addEventListener("click", () => {
                resetRequestForm.hidden = false;
                showResetButton.hidden = true;
            });
        }

        if (resetRequestForm) {
            resetRequestForm.addEventListener("submit", async (event) => {
                event.preventDefault();
                if (!resetRequestForm.reportValidity()) return;
                const button = resetRequestForm.querySelector("button[type='submit']");
                button.disabled = true;
                const redirectTo = new URL("reset-password.html", window.location.href).href;
                const { error } = await client.auth.resetPasswordForEmail(
                    resetRequestForm.elements.email.value.trim(),
                    { redirectTo }
                );
                if (error) {
                    setMessage(document.getElementById("password-reset-request-message"), "Could not send the reset email. Please try again.", true);
                } else {
                    setMessage(document.getElementById("password-reset-request-message"), "If that email has an account, a password reset link will arrive shortly. Check your inbox and spam folder.", false);
                }
                button.disabled = false;
            });
        }

        if (setNewPasswordForm) {
            setNewPasswordForm.hidden = false;
            setNewPasswordForm.addEventListener("submit", async (event) => {
                event.preventDefault();
                if (!setNewPasswordForm.reportValidity()) return;
                const password = setNewPasswordForm.elements.password.value;
                if (password !== setNewPasswordForm.elements.confirmPassword.value) {
                    setMessage(document.getElementById("set-password-message"), "The passwords do not match.", true);
                    return;
                }
                const button = setNewPasswordForm.querySelector("button[type='submit']");
                button.disabled = true;
                const { error } = await client.auth.updateUser({ password });
                if (error) {
                    setMessage(document.getElementById("set-password-message"), "This reset link may have expired. Request a new one and try again.", true);
                    button.disabled = false;
                    return;
                }
                setMessage(document.getElementById("set-password-message"), "Password updated. You can now sign in with your new password.", false);
                setNewPasswordForm.reset();
                button.disabled = false;
            });
        }

        if (signOut && !signOut.dataset.bound) {
            signOut.dataset.bound = "true";
            signOut.addEventListener("click", async () => {
                await client.auth.signOut();
                window.location.href = "login.html";
            });
        }

        if (loginForm) {
            loginForm.hidden = false;
            loginForm.addEventListener("submit", async (event) => {
                event.preventDefault();
                if (!loginForm.reportValidity()) return;
                const button = loginForm.querySelector("button[type='submit']");
                button.disabled = true;
                const { error } = await client.auth.signInWithPassword({
                    email: loginForm.elements.email.value.trim(),
                    password: loginForm.elements.password.value
                });
                if (error) {
                    console.error("Shamba Link sign-in error:", error.message);
                    setMessage(document.getElementById("login-message"), "Sign-in failed. Check your email and password, then try again.", true);
                    button.disabled = false;
                } else {
                    window.location.href = "dashboard.html";
                }
            });
        }

        if (registerForm) {
            registerForm.hidden = false;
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
                const redirectTo = new URL("dashboard.html", window.location.href).href;
                const { data, error } = await client.auth.signUp({
                    email: registerForm.elements.email.value.trim(),
                    password: registerForm.elements.password.value,
                    options: {
                        emailRedirectTo: redirectTo,
                        data: { full_name: registerForm.elements.fullName.value.trim() }
                    }
                });

                if (error) {
                    setMessage(document.getElementById("register-message"), "Account creation failed. Check the details and try again.", true);
                    button.disabled = false;
                } else if (data.session) {
                    window.location.href = "dashboard.html";
                } else {
                    setMessage(document.getElementById("register-message"), "Check your email for a confirmation link, then sign in.", false);
                    button.disabled = false;
                }
            });
        }

        document.querySelectorAll("#preview-auth-notice").forEach((notice) => {
            notice.hidden = true;
        });
    }

    async function renderLiveDashboard(client) {
        const list = document.getElementById("dashboard-listings");
        if (!list) return;

        const authPrompt = document.getElementById("dashboard-auth-required");
        const emptyState = document.getElementById("dashboard-empty-state");
        const signOut = document.getElementById("signOutButton");
        const user = await readSignedInUser(client);

        if (!user) {
            if (authPrompt) authPrompt.hidden = false;
            if (emptyState) emptyState.hidden = true;
            list.replaceChildren();
            return;
        }

        if (authPrompt) authPrompt.hidden = true;
        if (signOut) signOut.hidden = false;

        const { data, error } = await client
            .from(TABLE)
            .select("*")
            .eq("seller_id", user.id)
            .order("created_at", { ascending: false });

        list.replaceChildren();
        if (error) {
            setMessage(document.getElementById("dashboard-message"), "Your listings could not be loaded. Refresh and try again.", true);
            return;
        }

        if (emptyState) emptyState.hidden = Boolean(data && data.length);
        const activeStat = document.getElementById("dash-active-listings");
        if (activeStat) activeStat.textContent = String((data || []).filter((row) => row.status === "active").length);
        const trustStat = document.getElementById("dash-trust-score");
        if (trustStat) trustStat.textContent = "Profile unrated";
        (data || []).forEach((row) => {
            const item = document.createElement("article");
            item.className = "dashboard-listing";
            window.appendShambaText(item, "h3", row.product_name);
            window.appendShambaText(item, "p", `${row.price} · ${row.county}`);
            const status = window.appendShambaText(item, "p", `Status: ${row.status}`);
            status.className = `listing-status status-${row.status}`;

            const editButton = document.createElement("button");
            editButton.type = "button";
            editButton.className = "button";
            editButton.textContent = "Edit price";
            editButton.addEventListener("click", async () => {
                const price = window.prompt("Update price and unit", row.price);
                if (!price || !price.trim()) return;
                editButton.disabled = true;
                const { error: updateError } = await client
                    .from(TABLE)
                    .update({ price: price.trim() })
                    .eq("id", row.id)
                    .eq("seller_id", user.id);
                if (updateError) {
                    setMessage(document.getElementById("dashboard-message"), "The price could not be updated. Please try again.", true);
                    editButton.disabled = false;
                    return;
                }
                setMessage(document.getElementById("dashboard-message"), "Listing price updated.", false);
                renderLiveDashboard(client);
            });
            item.appendChild(editButton);

            const removeButton = document.createElement("button");
            removeButton.type = "button";
            removeButton.className = "button button-secondary";
            removeButton.textContent = "Remove listing";
            removeButton.addEventListener("click", async () => {
                removeButton.disabled = true;
                const { error: deleteError } = await client.from(TABLE).delete().eq("id", row.id).eq("seller_id", user.id);
                if (deleteError) {
                    setMessage(document.getElementById("dashboard-message"), "This listing could not be removed. Please try again.", true);
                    removeButton.disabled = false;
                    return;
                }
                if (row.image_path) await client.storage.from(IMAGE_BUCKET).remove([row.image_path]);
                renderLiveDashboard(client);
            });
            item.appendChild(removeButton);
            list.appendChild(item);
        });
    }

    async function startShambaSupabase(client) {
        if (window.SHAMBA_BACKEND_API_ENABLED) {
            return;
        }
        try {
            const { error } = await client.from(TABLE).select("id").limit(1);
            if (error) {
                showBackendSetupError(error);
                return;
            }

            showLivePageState(client);
            setupAuthentication(client);
            setupLiveFarmerForm(client);
            await loadLiveProducts(client);
            await loadLiveProductDetail(client);
            await renderLiveDashboard(client);

            if (document.getElementById("product-container")) {
                client.channel("shamba-public-listings")
                    .on("postgres_changes", { event: "*", schema: "public", table: TABLE }, () => loadLiveProducts(client))
                    .subscribe();
            }
        } catch (error) {
            showBackendSetupError(error);
        }
    }

    window.startShambaSupabase = startShambaSupabase;
})();
