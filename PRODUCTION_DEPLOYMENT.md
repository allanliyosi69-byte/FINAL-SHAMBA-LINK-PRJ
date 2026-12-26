# Production deployment

Recommended hosting combination: Render for the web service and Aiven for managed MySQL. Deploy
them in the nearest mutually available region and restrict database ingress to the app's outbound
network addresses where supported.

Deploy the project as one Render web service. The Express server serves both the API and the
`index.html` directory, so the public website and API use the same HTTPS origin.

The current local `.env` uses `DB_HOST=localhost`. That database is reachable only from this
computer; Render cannot connect to it. Before deploying, use a managed MySQL 8 instance with a
network endpoint reachable from Render, or use a secure private network/VPN. Do not expose a
development MySQL instance directly to the public internet.

## Required environment variables

- `DB_HOST`
- `DB_PORT` (normally `3306`)
- `DB_USER`
- `DB_PASSWORD`
- `DB_NAME`
- `DB_SSL` (`true` for the managed database connection)
- `DB_SSL_CA` (the provider's CA certificate, if required)
- `JWT_SECRET`
- `PORT` (set by the hosting provider)
- `ALLOWED_ORIGINS` (leave empty for same-origin deployment)
- `MPESA_CONSUMER_KEY`
- `MPESA_CONSUMER_SECRET`
- `MPESA_SHORTCODE`
- `MPESA_PASSKEY`
- `MPESA_CALLBACK_URL`
- `MPESA_ENVIRONMENT` (`sandbox` or `production`)

Generate `JWT_SECRET` using a random secret generator. Never use the local `.env` file in a hosted
environment.

## Database

Create a MySQL 8 database, run `backend/config/schema.sql`, and configure the database variables
listed above. Restrict database access to the application's network or private network.

## Render deployment

1. Push this project to a private GitHub repository.
2. Create a managed MySQL 8 database with TLS enabled and network access restricted to the
   application where possible. Apply `backend/config/schema.sql` and migrate any local data you want
   to keep.
3. In Render, create a Blueprint from the repository. It reads `render.yaml` and builds the
   included Docker image.
4. Enter the managed database connection values, provider CA certificate (if required), and
   M-Pesa credentials in the Render environment settings. Never commit `.env` or paste credentials
   into source files.
5. Leave `ALLOWED_ORIGINS` unset for the same-origin deployment. Set exact HTTPS origins only if a
   separately hosted frontend needs to call this API.
6. Initially keep `MPESA_ENVIRONMENT=sandbox`; set the callback URL to the Render HTTPS address
   ending in `/api/payments/mpesa/callback`.
7. Wait for `/api/health` to report `database: connected`, then verify account, listing, checkout,
   cancellation, and sandbox payment flows.
8. Switch to M-Pesa production only after Safaricom production approval and successful sandbox
   callback verification.

## Local container test

```powershell
docker build -t shamba-link .
docker run --env-file .env -p 5000:5000 shamba-link
```

The included `Dockerfile` starts the service on port `5000`. Render provides HTTPS termination and
uses `/api/health` for service health checks.

## M-Pesa

`MPESA_CALLBACK_URL` must be the public HTTPS endpoint:

```text
https://YOUR-DOMAIN.example/api/payments/mpesa/callback
```

Run `npm run mpesa:preflight` against the hosted environment variables before switch to production.
