# Application Configuration Reference

This document outlines all configuration variables, environment flags, and runtime settings supported by Wridhy.

---

## 1. Environment Files

Wridhy loads configuration from:

- `apps/api/.env` (for backend server, database, and authentication)
- `apps/web/.env.local` (for frontend Next.js variables during development)

When running the standalone binary, environment variables can be passed directly via your shell or a `.env` file located in the same directory as the executable.

---

## 2. Configuration Variables

### Database Settings

| Variable             | Type                            | Default                  | Description                                                                                                                                                                                                                                                                              |
| :------------------- | :------------------------------ | :----------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`       | String                          | _Empty_                  | Connection string for the database.<br>• If starts with `postgres://` or `postgresql://` $\rightarrow$ Connects to PostgreSQL.<br>• If starts with `file:` (e.g. `file:~/.wridhy/wridhy.db`) or ends with `.db` $\rightarrow$ Connects to SQLite.<br>• If omitted, defaults to SQLite. |
| `DB_DIALECT`         | String (`sqlite` \| `postgres`) | _Auto-detected_          | Explicitly forces the database engine, overriding whatever is present in `DATABASE_URL`. Set `DB_DIALECT=sqlite` to run SQLite without modifying existing postgres connection strings.                                                                                                   |
| `SQLITE_DB_PATH`     | String (File path)              | `~/.wridhy/wridhy.db`  | Explicit file path for the SQLite database file when running in SQLite mode. Supports tilde paths (e.g. `~/.wridhy/my_data.db`) and relative paths (e.g. `./data/wridhy.db`).                                                                                                          |
| `WRIDHY_LOCAL_MODE` | Boolean (`true` \| `false`)     | `false` (`true` in binary) | An install on your own machine. You still sign in, but new accounts are never asked to verify an email address. SQLite installs behave this way regardless. |

---

### Server & Network

| Variable   | Type                                             | Default                        | Description                                                                                                                |
| :--------- | :----------------------------------------------- | :----------------------------- | :------------------------------------------------------------------------------------------------------------------------- |
| `PORT`     | Integer                                          | `3001` (API) / `3000` (Binary) | The HTTP port the Hono server listens on. In standalone binary mode, the unified frontend and backend listen on this port. |
| `NODE_ENV` | String (`development` \| `production` \| `test`) | `development`                  | Node runtime environment mode. In development mode, verbose error messages are returned in API error responses.            |

---

### Authentication (Better Auth)

| Variable                                                  | Type                 | Default                                       | Description                                                                                                                                              |
| :-------------------------------------------------------- | :------------------- | :-------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BETTER_AUTH_SECRET`                                      | String               | _Required in Prod_                            | Encryption key used to sign session cookies and JWT tokens. In standalone local mode, a fallback default secret is automatically provided if left blank. |
| `BETTER_AUTH_URL` (or `AUTH_BASE_URL`)                    | String (URL)         | `http://localhost:3001`                       | Publicly accessible base URL of the authentication server. Used for generating email verification and callback URLs.                                     |
| `BETTER_AUTH_TRUSTED_ORIGINS` (or `AUTH_TRUSTED_ORIGINS`) | Comma-separated URLs | `http://localhost:3000,http://127.0.0.1:3000` | Frontend origins allowed to call the API with a login. `WEB_URL` and the address a request was made to (same origin, such as a LAN IP) are always allowed. |

---

### Email Delivery (Cloud / PostgreSQL Mode)

When running in multi-tenant PostgreSQL mode, Wridhy can send email verification links and transactional notices:

| Variable                     | Type                                       | Default                     | Description                                                                                                                                                                                                         |
| :--------------------------- | :----------------------------------------- | :-------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `EMAIL_PROVIDER`             | String (`console` \| `resend` \| `custom`) | `console`                   | The email delivery driver to use.<br>• `console`: Prints verification URLs to server stdout (ideal for development).<br>• `resend`: Uses the Resend API.<br>• `custom`: Dynamically loads an external JS/TS module. |
| `RESEND_API_KEY`             | String                                     | _None_                      | Your Resend API key (required when `EMAIL_PROVIDER=resend`).                                                                                                                                                        |
| `EMAIL_FROM`                 | String (Email)                             | `no-reply@wridhy.internal` | The "From" address for outgoing emails.                                                                                                                                                                             |
| `EMAIL_CUSTOM_PROVIDER_PATH` | String (File path)                         | _None_                      | Path to a custom email provider module (used when `EMAIL_PROVIDER=custom`).                                                                                                                                         |

> [!NOTE]
> When running in SQLite or local mode, email verification is automatically bypassed—no emails are dispatched.

---

### Gmail Statement Sync (Optional Opt-In)

Wridhy supports optional, read-only Gmail access to automatically fetch and import bank/credit card statement PDFs (auto-tagging each statement to the month of its last transaction).

| Variable               | Type         | Default                                | Description                                                                                                         |
| :--------------------- | :----------- | :------------------------------------- | :------------------------------------------------------------------------------------------------------------------ |
| `GOOGLE_CLIENT_ID`     | String       | _None_                                 | Google Cloud OAuth 2.0 Client ID. Enables both **Connect Gmail** and **Sign in with Google**.                     |
| `GOOGLE_CLIENT_SECRET` | String       | _None_                                 | Google Cloud OAuth 2.0 Client Secret.                                                                               |
| `GOOGLE_REDIRECT_URI`  | String (URL) | `${BETTER_AUTH_URL}/v1/gmail/callback` | Authorized redirect URI registered in Google Cloud Console.                                                         |
| `WEB_URL`              | String (URL) | `http://localhost:3000`                | Frontend base URL used for post-OAuth redirects and generating household invite links.                              |
| `ENCRYPTION_KEY`       | String       | Falls back to `BETTER_AUTH_SECRET`     | Secret used to derive the AES-256-GCM key for encrypting stored Gmail OAuth tokens and saved account PDF passwords. |

#### Google Cloud Console Setup

1. Create a project in [Google Cloud Console](https://console.cloud.google.com/) and enable the **Gmail API**.
2. Configure the **OAuth consent screen**:
   - Add the `https://www.googleapis.com/auth/gmail.readonly` and `https://www.googleapis.com/auth/userinfo.email` scopes.
   - For personal or family self-hosted deployments, keep the app in **Testing** mode and add your family members' Gmail addresses under **Test users** (no Google app verification required).
5. Create an **OAuth 2.0 Client ID** (Web application) and add both redirect URIs to **Authorized redirect URIs**:
   - **Connect Gmail:** `http://localhost:3001/v1/gmail/callback` (local dev) or `http://localhost:3000/v1/gmail/callback` (standalone binary).
   - **Sign in with Google:** `http://localhost:3001/api/auth/callback/google` (local dev) or `http://localhost:3000/api/auth/callback/google` (standalone binary, controlled by `BETTER_AUTH_URL`, which defaults to the `GOOGLE_REDIRECT_URI` origin or `http://localhost:3000` in the binary).
6. Add `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, and `WEB_URL` to `apps/api/.env` (for local dev, and if using PostgreSQL, run `pnpm --filter @wridhy/db exec drizzle-kit push` after pulling schema updates) or to a `.env` file in the same directory as the standalone binary (with `GOOGLE_REDIRECT_URI=http://localhost:3000/v1/gmail/callback`). See [Installation (Non-Developers)](./installation-non-dev.md#5-optional-connect-gmail-for-automatic-statement-sync) for a step-by-step walkthrough.

#### Multi-User Household Sync

- Each household member signs into their own Wridhy profile, connects their Gmail (opt-in) under **Settings → Gmail Statement Sync**, and accepts the household link generated from **Settings → Household → Link Wridhy Profile**.
- Once linked and opted in, clicking **Sync Statements Now** pulls statements from all opted-in household Gmail inboxes without needing to log into anyone else's account.

---

### Frontend Build & Client Settings

| Variable                 | Type                       | Default                 | Description                                                                                                                                                                         |
| :----------------------- | :------------------------- | :---------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_API_URL`    | String (URL)               | `http://localhost:3001` | Target URL used by the browser to communicate with the API. For the embedded standalone binary, this is set to an empty string (`""`) so API calls use relative paths (`/api/...`). |
| `NEXT_OUTPUT_EXPORT`     | String (`true` \| `false`) | `false`                 | When set to `'true'`, Next.js outputs a static HTML/JS/CSS export (`apps/web/out`) instead of requiring a Node.js server. Used when packaging the standalone binary.                |

---

### Accounts on a local install

The first visit asks you to create an account. An install that was used before accounts existed keeps its data: the first account takes it over. To let someone else in your household sign in, use **Link Profile** on the Household tab: create their login there, or pick an existing account that has no data of its own. Server installs send an invite link instead.

Forgotten password, run where Wridhy is installed:

```bash
wridhy reset-password you@example.com                                    # standalone binary
docker exec -it wridhy wridhy reset-password you@example.com             # Docker
pnpm --filter @wridhy/db run reset-password you@example.com              # from source
```

---

## 3. Sample Configuration Files

### Sample 1: SQLite Mode (`apps/api/.env`)

Zero-configuration, lightweight local development:

```env
DB_DIALECT=sqlite
PORT=3001
NODE_ENV=development
BETTER_AUTH_URL=http://localhost:3001
BETTER_AUTH_TRUSTED_ORIGINS=http://localhost:3000,http://127.0.0.1:3000
```

---

### Sample 2: PostgreSQL Local Mode (`apps/api/.env`)

Development with local Dockerized PostgreSQL:

```env
DATABASE_URL=postgres://momoney:momoney_dev@localhost:5432/momoney_db2
PORT=3001
NODE_ENV=development
BETTER_AUTH_SECRET=super_secret_local_dev_token_123456
BETTER_AUTH_URL=http://localhost:3001
BETTER_AUTH_TRUSTED_ORIGINS=http://localhost:3000,http://127.0.0.1:3000
EMAIL_PROVIDER=console
```

---

### Sample 3: Self-Hosted Server Deployment (`apps/api/.env`)

Running on your own server (e.g. a home server or a VPS):

```env
DATABASE_URL=postgres://user:strong_password@db.provider.internal:5432/wridhy_production?sslmode=require
PORT=3001
NODE_ENV=production
BETTER_AUTH_SECRET=generate_with_openssl_rand_hex_32
BETTER_AUTH_URL=https://api.yourdomain.com
BETTER_AUTH_TRUSTED_ORIGINS=https://app.yourdomain.com
EMAIL_PROVIDER=resend
RESEND_API_KEY=re_1234567890abcdef
EMAIL_FROM=hello@yourdomain.com
```
