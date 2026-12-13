# Proposal: Wridhy on mobile, alongside desktop

**Status:** Draft for decision · **Date:** 2026-12-12 · **Audited:** `redesign/ui` at `c37f61d`

## 1. Verdict

**Not ready to ship a mobile app yet. Ready to start, after a short round of fixes.** No rewrite is needed.

| Area | State | Notes |
| --- | --- | --- |
| Backend architecture | Good | Parsing, categorisation and most analytics run on the server, so a phone can be a thin client |
| Multi-user data isolation | **Blocker** | One user can modify data that belongs to, or is shared with, others |
| Local / self-hosted safety | **Blocker** | No login, open CORS, listens on the network |
| Mobile authentication | Missing | Cookie sessions only |
| API contract | Partial | Consistent envelope with gaps; response types are not shared |
| Database migrations | Needs work | Checked-in migrations are behind the schema |
| Tests and CI | Missing | No test files; CI only builds release binaries; API lint fails to run |
| Hosting | Missing | A Dockerfile exists, but nothing for running a multi-user service |

Desktop stays. Mobile is added as a second client of the same API.

## 2. Decide this first: where does the data live?

A phone cannot use the desktop binary's local database. A mobile app therefore needs a server.

This conflicts with what Wridhy promises today. The landing page says it "Runs 100% offline" and that statements deserve better than "being uploaded to yet another company's cloud".

| Option | What it means | Cost | Verdict |
| --- | --- | --- | --- |
| **A. App connects to a server** that the user self-hosts | One codebase for data and logic. Server URL is a setting in the app | Low to medium | **Recommended** |
| B. Offline database on the phone, synced | Keeps the offline promise. Needs sync, conflict handling and parsers on the device | Very high | Not now |
| C. Phone pairs with the desktop app over the home network | Data stays at home. Works only when the desktop is on and reachable | Medium | Possible later |

With option A there are two ways to use Wridhy, and the public wording should say which is which:

1. **Desktop, offline:** unchanged. Data stays on the laptop.
2. **Self-hosted:** web and mobile against the user's own server.

We will not run a hosted service. Self-hosting is the only server setup we support.

## 3. Audit findings

"Reproduced" means confirmed by running the code against a throwaway SQLite database. "Code" means found by reading it.

### 3.1 Fix before anyone else's data is on a server

| # | Finding | Evidence | Fix |
| --- | --- | --- | --- |
| 1 | **Any user can erase another user's owner splits.** Bulk owner assignment deletes `transaction_owners` for every ID sent, before filtering to the caller's transactions. The caller needs the victim's transaction IDs. [transactions.ts](../../apps/api/src/routes/transactions.ts) | Reproduced | Delete only for the filtered transaction IDs |
| 2 | **Any user can edit or delete system rules,** which apply to everyone. [rules.ts](../../apps/api/src/routes/rules.ts) | Reproduced (delete) | System rules read-only; per-user overrides |
| 3 | **Any user can delete unprotected system categories** (for example Food & Dining). The delete also removes or repoints *all* users' rules, merchants and invoice items for that category. It is rejected only if another user's transaction still uses it. [categories.ts](../../apps/api/src/routes/categories.ts) | Reproduced | Same as above, and scope every statement by `userId` |
| 4 | **Gmail connect can be hijacked.** The OAuth `state` holds only a user ID and is not tied to the browser that started the flow. An attacker can send their connect link to someone else; if that person approves it within 15 minutes, their mailbox is linked to the attacker's account. [gmail.ts](../../apps/api/src/routes/gmail.ts) | Code | Require a session on the callback and match it to `state`; add a single-use nonce and PKCE |
| 5 | **Submitted IDs are not checked for ownership** (`categoryId` on single transaction update, rules and merchants; `ownerId` on assets and liabilities) | Code | One shared ownership check |

### 3.2 Local and self-hosted safety (affects desktop users today)

| # | Finding | Evidence | Fix |
| --- | --- | --- | --- |
| 6 | **A web page can read a desktop user's finances.** In SQLite or local mode no login is required, and CORS echoes any origin with credentials allowed. A request from `https://evil.example` returned `200`. Some browsers now restrict public-to-localhost requests, but we should not rely on that. [cors.ts](../../apps/api/src/middleware/cors.ts), [auth.ts](../../apps/api/src/middleware/auth.ts) | Reproduced | Origin allow-list; check the `Host` header |
| 7 | **The binary listens on all network interfaces** (Bun's default), so others on the same Wi-Fi can reach the unauthenticated API. [standalone.ts](../../apps/api/src/standalone.ts) | Code | Bind to `127.0.0.1` unless the user opts in |
| 8 | **Auth fails open.** With no `DATABASE_URL`, the server falls back to SQLite, which disables login | Code | Make local mode an explicit setting, never inferred |
| 9 | **The encryption key is public in the desktop build.** The secret defaults to a string in this repository, so stored account numbers, PDF passwords and Gmail tokens can be decrypted by anyone who has the database file. [polyfill.ts](../../apps/api/src/polyfill.ts), [crypto.ts](../../apps/api/src/lib/crypto.ts) | Code | Generate a random key on first run; keep it in the OS keychain; re-encrypt existing values |
| 10 | [docker-compose.yml](../../docker-compose.yml) sets no secret and publishes Postgres on port 5432 with a known password | Code | Require a secret; do not publish the database port |

### 3.3 Gaps that block or slow a mobile client

**Authentication**
- Sessions are cookie-only. Better Auth's Expo plugin is not enabled, and no app URL scheme is trusted.
- [middleware.ts](../../apps/web/middleware.ts) looks only for `better-auth.session_token`. Over HTTPS, Better Auth names the cookie `__Secure-better-auth.session_token`, so a production web deployment would likely bounce signed-in users to `/login` (code, not run).
- Gmail connect redirects to the web app, with no deep link back into an app.

**API contract**
- Validation errors return a raw `ZodError`, not `{ error: { code, message } }` (reproduced).
- The web app declares its own response types; only a few files import `@wridhy/types`, and in the API only the insights service does. A second client would copy them again.
- No request size limit on uploads and no rate limiting outside what Better Auth provides for auth routes.
- Money is handled as floating point in several places, and equal splits lose remainders (100 split three ways stores 99.99).
- Dates are timestamps with no stated timezone rule. A phone that travels will expose this.

**Data layer**
- Three definitions of the schema (Postgres, SQLite, init SQL) are kept in step by hand, and the Drizzle migrations lack the Gmail, salary and household-invite tables.
- The Drizzle schema declares no secondary indexes, so databases created with `drizzle-kit push` miss those the init script adds. `transaction_owners` has none in either.
- SQLite mode crashes under Node (`require is not defined`), and sign-up there returns `500` (`no such function: gen_random_uuid`). Both reproduced.

**Household sharing**
- A linked member cannot leave; only the household owner can remove the link by deleting the owner.
- Accepting an invite shows all the member's accounts to the inviter. Only Gmail has a separate opt-in.

**Web on a phone**
- The sidebar is fixed at 240 px (64 px collapsed) with no mobile drawer, so the current web app is not usable on a small screen. Large pages (net worth, rules, transactions) are built for desktop.

**What is in good shape**
- Versioned `/v1` REST API with a standard success envelope.
- Queries are mostly scoped by `userId`; the exceptions are listed above.
- `rules-engine`, `types` and `utils` are small and portable.
- Gmail tokens, PDF passwords and account numbers are encrypted with AES-256-GCM (the key handling needs work, not the cipher).
- Account deletion already exists, which both app stores require.
- Type-check passes across the workspace.

## 4. Proposed approach

### 4.1 Client technology

| Option | Reuse | Fit |
| --- | --- | --- |
| **Expo (React Native)** | Language, types, API client, formatting, auth library. UI is rewritten | **Recommended.** Native feel, secure storage, biometrics, share sheet |
| Responsive web + PWA | Almost everything | Cheapest. No store listing; weaker on secure storage and biometrics |
| Capacitor around the web build | Most of the UI | Still needs the responsive rework, and server-side session checks complicate a static export |
| Flutter or fully native | Little | Not justified for a small team working in TypeScript |

If the goal is only "check my spending on my phone", do the responsive web work and stop there. For an app in the stores, use Expo.

### 4.2 Target layout

```
apps/
  api/        one backend for every client
  web/        desktop and browser (also builds the desktop binary)
  mobile/     new: Expo + Expo Router
  landing/
packages/
  types/      request and response schemas: the API contract
  api-client/ new: typed client used by web and mobile
  utils/      currency and date formatting
  db/  parsers/  rules-engine/    server only
```

### 4.3 What mobile v1 includes

Phones suit quick review and triage. Heavy data entry stays on desktop.

| In v1 | Later | Desktop only for now |
| --- | --- | --- |
| Sign in (email, Google, Apple), biometric lock | Gmail scan and import | Rules management |
| Dashboard | Upload a statement PDF from the share sheet | Invoice creation |
| Transactions: search, filter, set category and owner | Push notifications (new statement, items to review) | Salary and income editing |
| Monthly insights | Net worth editing | Bulk import and exports |
| Net worth and invoices, read-only | Offline read cache | |
| Privacy mode, account deletion | | |

## 5. Plan

Sizes are relative (S, M, L). They are not calendar estimates.

### Phase 0: Close the holes (S)
- Fix findings 1 to 10.
- Add an integration test that uses two users and asserts neither can read or change the other's data, for every route.
- Add CI: type-check, lint (repair the API config), tests.

**Done when:** the two-user tests pass in CI and an anonymous cross-origin request is refused.

### Phase 1: Make the API ready for a second client (M)
- Enable Better Auth's Expo plugin; trust the app scheme; fix the secure-cookie check.
- Move request and response schemas into `packages/types`; build `packages/api-client`; switch the web app to it.
- One error shape, including validation errors.
- Decide and document money (decimal or integer paise) and date (calendar date, no timezone) rules.
- Generate proper migrations, add indexes, stop using `push` outside development.
- Add upload limits and rate limits.
- Set up a self-hosted test server over HTTPS with backups.

**Done when:** a script holding only a mobile-style session can sign in and complete every v1 action against that server.

### Phase 2: Build the mobile app (L)
- `apps/mobile` with auth, then transactions triage, then dashboard and insights, then the read-only views.
- Session in SecureStore; biometric lock; hide content in the app switcher.
- Server URL setting for self-hosters.
- Private testing through TestFlight and Play closed testing.

**Done when:** testers can use it daily against real statements without needing the web app for v1 tasks.

### Phase 3: Security hardening and public launch (M)
This is the "phase 2 security" work. It does not block building the app, but it does block a public launch.

| Item | Proposal |
| --- | --- |
| In transit | TLS only, HSTS |
| At rest | Encrypted database volume and backups |
| Sensitive fields | Keep field encryption. Require a dedicated `ENCRYPTION_KEY`, version it so it can be rotated, hold it in a key management service |
| Accounts | Two-factor or passkeys, session list and remote sign-out, shorter sessions on mobile |
| Household | Explicit consent for account sharing; leave-household action |
| Operations | No statement contents or search terms in logs, audit trail, dependency scanning, tested restores, a breach response plan |
| External review | Penetration test before public launch |

**Not recommended: end-to-end encryption.** The server has to read transactions to parse, categorise, search and total them. Encrypting descriptions and amounts so the server cannot read them would mean moving all of that onto devices. Offer self-hosting and desktop mode to users who want that guarantee.

## 6. Outside the code

These can set the launch date, so start on them early. Rules change; confirm each against the official page before acting.

| Topic | What applies | Action |
| --- | --- | --- |
| **Gmail access** | `gmail.readonly` is a restricted scope. An app that handles that data on a server we run needs Google verification and a yearly third-party security assessment (CASA) ([guide](https://developer.nylas.com/docs/provider-guides/google/google-verification-security-assessment-guide/)) | We run no server. Self-hosters keep using their own Google credentials |
| **Apple** | Offering Google sign-in requires a privacy-preserving alternative such as Sign in with Apple; account deletion must be available in the app ([guidelines](https://developer.apple.com/app-store/review/guidelines/)) | Add Apple sign-in in Phase 1 |
| **Google Play** | Third-party sources say finance apps need an organisation account (with a D-U-N-S number), and new personal accounts must run a 12-tester, 14-day closed test ([overview](https://goingstellar.ro/research/google-play-developer-account-2026-personal-vs-organization/)) | Register as an organisation |
| **Licence** | The README says MIT; there is no `LICENSE` file | Add one |

## 7. Decisions needed

| Decision | Recommendation |
| --- | --- |
| Store app, or is a mobile-friendly web enough? | Expo app |
| Gmail in mobile v1? | No |
| Platforms | Build both with Expo; test on the one you use daily first |

## 8. Next step

Start Phase 0. Findings 1 to 3, 6 and 7 are small, contained changes. Findings 4 and 9 need a little design, 9 because existing encrypted values must be migrated.

## Limits of this audit

- Not run: the PostgreSQL mode, the web UI in a browser or on a phone, the Docker image, the Gmail flow, or the statement parsers.
- Not reviewed in detail: salary, income-growth and insights calculations, and parser accuracy.
- No dependency vulnerability scan.
