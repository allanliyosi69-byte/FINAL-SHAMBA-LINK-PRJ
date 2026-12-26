# Shamba Kenya Link

**Connecting Kenyan Farmers to Buyers**

Shamba Kenya Link is a Kenyan agricultural marketplace project intended to help buyers discover farm products and connect with farmers. The repository contains the website pages and styling, product imagery, JavaScript application code, Node.js/MySQL API modules, database SQL, and deployment notes.

## Project contents

| Area | Contents |
|---|---|
| Website | HTML pages for the home page, products, farmers, login, registration, checkout, tracking, contact and about sections |
| Frontend assets | CSS, browser JavaScript, logos and agricultural product photographs |
| API modules | Express route, controller, authentication and database modules |
| Database | MySQL schema and Supabase setup SQL |
| Payments | M-Pesa Daraja integration/preflight material and payment modules |
| Deployment | Dockerfile, Render configuration and deployment guides |
| Tests | API smoke-test file and npm test configuration |

## Technology

- HTML, CSS and browser JavaScript
- Node.js and Express
- MySQL with mysql2
- JSON Web Tokens and bcryptjs
- Supabase browser client (publishable key only)
- Docker and Render configuration
- Safaricom Daraja M-Pesa integration

## Current repository status

This is a project source repository, not a verified live production service. The latest upload contains the project files, but they are currently arranged mostly at the repository root rather than in the directory structure referenced by the deployment configuration and npm scripts.

**Important:** the current uploaded tree does not include the configured `backend/server.js` entry point, the `backend/` and `scripts/` directory structure, or the `.env.example` file referenced by the setup guide. As a result, the existing `npm start`, test and Docker commands should not be considered verified or ready to deploy until the original folder structure and missing files are restored and checked. Do not assume that a successful GitHub upload means the application has passed runtime tests.

## Local setup

1. Install Node.js (the Dockerfile currently uses Node 20).
2. Install dependencies with:

   ```bash
   npm ci
   ```

3. Create a private local `.env` file using the environment variables documented in [LIVE-LAUNCH-SETUP.md](LIVE-LAUNCH-SETUP.md) and [PRODUCTION_DEPLOYMENT.md](PRODUCTION_DEPLOYMENT.md).
4. Configure a MySQL database and run the reviewed MySQL schema against that database.
5. Restore/verify the expected backend and scripts directory layout before using the npm start, test or Docker commands.

Do not commit your real `.env` file or production credentials.

## Security notes

- Never commit `.env`, database passwords, JWT secrets, M-Pesa consumer secrets/passkeys, or private database exports.
- The browser Supabase configuration must contain only a publishable key. Keep database access protected with correctly configured Row Level Security (RLS) policies.
- Use synthetic sample records in public demonstrations. Do not publish real farmers' personal details without their permission.
- Use M-Pesa sandbox credentials for testing. Production payments require a separately verified deployment and callback configuration.
- Review the SQL policies, authentication, payment callbacks, CORS allowlist and authorization checks before inviting real users.

## Deployment

Deployment configuration is included for Docker/Render. It is configuration only; no successful production deployment or live payment flow is claimed by this repository. Follow [PRODUCTION_DEPLOYMENT.md](PRODUCTION_DEPLOYMENT.md) only after the source layout and missing runtime files have been restored and the tests pass.

## Project ownership

Independent academic/personal project by the repository owner.
