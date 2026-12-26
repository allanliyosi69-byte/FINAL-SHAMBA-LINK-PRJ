# Shamba Link: setup for a live site

The Express API is the active backend for sign-in, farmer listings, carts, orders and payments. It uses MySQL; the separate Supabase setup below does not create or configure the MySQL tables used by the API.

## Set up the Express backend (MySQL)

1. Create a MySQL 8 database and a dedicated database user. Grant that user access only to this database.
2. Copy `.env.example` to `.env` in the project root and set `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, and a long random `JWT_SECRET`. Keep `.env` private.
3. Select the database, then run `backend/config/schema.sql` once. It creates all tables used by the API and widens `products.image` so farmer-uploaded images fit.
4. Configure `ALLOWED_ORIGINS` with the exact frontend origins, separated by commas.
5. Start the API with `npm start`; check `http://localhost:5000/api/health`. A healthy response reports a connected database.
6. Serve the website over HTTP (for example `npm run start:frontend`) and set `window.SHAMBA_API_BASE` before `script.js` loads when the API is hosted somewhere other than `http://localhost:5000/api`.
7. Run `npm test` before deployment. Tests need the configured MySQL database to be reachable.

## Step 1: Create your Supabase project

These remaining steps configure the alternate Supabase browser implementation. They are not required by the active Express/MySQL API, and running the Supabase SQL does not provision MySQL.

1. Sign in at the [Supabase dashboard](https://supabase.com/dashboard). Create an account first if you do not have one.
2. Create a project called **Shamba Link**. Choose the nearest region Supabase offers for your customers.
3. Save the database password somewhere private. Wait for the project to finish setting up.

## Step 2: Create the database and image storage

1. In this project, open **SQL Editor** and choose **New query**.
2. Open `supabase-setup.sql` from this folder, copy all of its contents, paste them into the query, and click **Run** once.
3. The setup creates farmer profiles, listings, order tables, the image bucket, and access rules. New accounts receive a farmer profile automatically. New listings are `pending` until you review them. Checkout is still a browser-only demonstration; the order tables do not accept website writes yet.

## Step 3: Connect this website

1. In the Supabase project, choose **Connect** to find the Project URL and publishable key. You can also find keys under **Project Settings > API Keys**.
2. Open `supabase-config.js` in this folder. Paste those two values into `url` and `publishableKey`, keeping the quotation marks. The key usually starts with `sb_publishable_`.
3. Save the file. This website uses the publishable key in the browser. Never put a secret or `service_role` key in this file or share one in chat.

## Step 4: Allow sign-in redirects

1. Run the site with VS Code Live Server; do not open the pages using a `file://` address.
2. In Supabase, open **Authentication > URL Configuration**.
3. While developing locally, add the Live Server address shown in your browser to **Redirect URLs**, followed by `/**`. For example, if the address begins `http://127.0.0.1:5500/`, add `http://127.0.0.1:5500/**`. Use your actual address if the host or port is different.
4. After you deploy, set **Site URL** to your real HTTPS site address and add `https://YOUR-DOMAIN/**` to **Redirect URLs**. Replace `YOUR-DOMAIN` with the real domain.

Supabase requires redirect targets to be on the allowed list. See the official [redirect URL guide](https://supabase.com/docs/guides/auth/redirect-urls).

## Step 5: Try the listing flow

1. Open `register.html` through Live Server and create a farmer account. Confirm the email if Supabase asks you to.
2. Confirm the account has a row in **Table Editor > farmer_profiles**, then sign in and submit a sample listing. Open **Table Editor > products** in Supabase.
3. Review the listing and the farmer's permission before changing its `status` from `pending` to `active`.
4. Open Products in another browser tab to confirm the approved listing appears.

## Before inviting customers

- Replace example listings only with real listings whose farmers agreed to publish their names, products, images, and contact details.
- Add a real Shamba Link support phone number and a privacy notice explaining how seller details are used.
- Deploy over HTTPS, then update Supabase's Site URL and redirect list to the deployed domain.
- Listing approval is manual in Supabase; there is no admin review screen yet.
- Review Supabase's current plan and usage limits before launch.

## M-Pesa Daraja

### Create the sandbox app

1. Open <https://developer.safaricom.co.ke/>.
2. Sign up or sign in and verify the account if prompted.
3. Open `My Apps`, then choose `Add a new app`.
4. Select the `M-Pesa` APIs or `M-Pesa Express` product, give the app a name, and create it.
5. Open the app and copy:
   - Consumer Key
   - Consumer Secret
   - Shortcode: use the sandbox PayBill or Till number shown in the app/library
   - Lipa Na M-Pesa Passkey
6. For callback testing, use a publicly accessible HTTPS URL. A tunnel is suitable for local testing;
   configure the tunnel to forward the public callback path to `http://127.0.0.1:5000/api/payments/mpesa/callback`.
7. Put each value only into the local `.env` file. Do not paste secrets into frontend files or chat.

Run the local credential check:

```powershell
node scripts/mpesa-preflight.js
```

The Express API includes a Safaricom Daraja STK Push flow. Add these values to `.env`:

- `MPESA_CONSUMER_KEY`
- `MPESA_CONSUMER_SECRET`
- `MPESA_SHORTCODE`
- `MPESA_PASSKEY`
- `MPESA_CALLBACK_URL`
- `MPESA_ENVIRONMENT` (`sandbox` or `production`)

`MPESA_CALLBACK_URL` must be the publicly reachable HTTPS callback, for example
`https://your-domain.example/api/payments/mpesa/callback`. Local callback testing requires an HTTPS
tunnel. Never add Daraja credentials to frontend files or share them in chat.

## Deployment configuration

Configure `ALLOWED_ORIGINS` in `.env` with the exact HTTPS frontend origins that may call the API,
separated by commas.

Set `window.SHAMBA_API_BASE` before `script.js` is loaded to point the frontend at the deployed API,
for example:

```html
<script>
    window.SHAMBA_API_BASE = "https://api.example.com/api";
</script>
<script src="script.js"></script>
```

## Start commands

From the project root:

```powershell
node backend/server.js
node -e "const http=require('http'),fs=require('fs'),path=require('path');const root=path.resolve('index.html');http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]);if(p==='/'||p==='')p='/index.html';const f=path.join(root,p);fs.readFile(f,(e,d)=>{if(e){res.writeHead(404);res.end('Not found');return;}const ext=path.extname(f);res.setHeader('Content-Type',ext=== '.html'?'text/html':ext=== '.js'?'application/javascript':ext=== '.css'?'text/css':'application/octet-stream');res.end(d);}).listen(4173,'127.0.0.1',()=>console.log('Frontend running at http://127.0.0.1:4173'));"
```

## Production launch checklist

- Rotate all database, JWT and Daraja credentials before deployment if any values have been shared.
- Set `JWT_SECRET` to a long random value.
- Set `ALLOWED_ORIGINS` to the exact HTTPS frontend origin.
- Set `window.SHAMBA_API_BASE` to the public HTTPS API URL.
- Set public Daraja credentials only in backend environment variables.
- Use an HTTPS callback URL ending in `/api/payments/mpesa/callback`.
- Run database and API backups before changing production data.
- Run `node --test backend/tests/api-smoke.test.js` before deployment.

For reference, see Supabase's [API key guide](https://supabase.com/docs/guides/getting-started/api-keys) and [row-level security guide](https://supabase.com/docs/guides/database/postgres/row-level-security).
