# Household Management & Linking — Architecture Proposal (Option A)

## 1. Problem Statement

Wridhy currently treats **Household Management** as a one-way "Gmail + Bank Account list" sharing feature layered on top of a strictly single-user (`userId`-scoped) database schema.

When User A adds a household member (e.g., `"Priya"`), enters financial data for them (invoices, net worth, salary, transactions), and sends an invite link for User B (Priya) to sign up and link their Wridhy account:

1. **User B lands in an empty workspace.** None of the data User A created for `"Priya"` (or for the household) is visible to User B.
2. **Data sharing is one-way and incomplete.** Even after linking, User A only gains read-only visibility into User B's `financialAccounts` and opt-in Gmail statement scanning—while User B gets zero visibility into User A's accounts, statements, transactions, invoices, or net worth.

### Audited Gaps in the Current Codebase

| Domain | Current Behavior | Gap |
| :--- | :--- | :--- |
| **Data Model** (`packages/db/src/schema.ts`) | `owners` belongs to a single `userId` with an optional `linkedUserId` and `gmailSyncShared` boolean. There is no `households` entity or reciprocal link. | `owners` rows are isolated labels per user, not members of a shared workspace. |
| **Financial Accounts** (`apps/api/src/lib/household-accounts.ts`, `apps/api/src/routes/accounts.ts`) | `getHouseholdAccessibleAccounts(userId)` only queries `owners` where `owners.userId = userId` and `linkedUserId IS NOT NULL`. | **One-way only.** User A sees User B's accounts (`isFamilyAccount: true, isReadOnly: true`), but User B cannot see User A's accounts. |
| **Gmail Sync & Statements** (`apps/api/src/routes/gmail.ts`, `apps/api/src/routes/statements.ts`, `apps/api/src/services/statement-import.service.ts`) | User A can scan User B's Gmail (when `gmailSyncShared = true`) and import statements for User B's account, but `importParsedStatement` writes `statements` and `transactions` with `userId = A`. | `GET /v1/statements` filters by `eq(statements.userId, userId)`. User B sees **none** of the statements or transactions imported for their own account. |
| **Transactions & Splits** (`apps/api/src/routes/transactions.ts`) | Queries filter strictly by `eq(transactions.userId, userId)`. | Transactions assigned or split to User B's `ownerId` by User A are invisible to User B. |
| **Invoices** (`apps/api/src/routes/invoices.ts`) | `GET /v1/invoices` and `loadInvoice` filter strictly by `eq(invoices.userId, userId)`. | Even though `invoiceItems.owners` stores a JSONB snapshot of each member's `ownerId` and share, User B cannot see invoices they are part of. |
| **Net Worth** (`apps/api/src/routes/networth.ts`) | `assets`, `liabilities`, `netWorthSnapshots`, and `netWorthDrafts` all filter by `userId` + `ownerId`. | If User A tracks User B's assets/liabilities/snapshots under User B's `owner` profile, User B sees an empty Net Worth page (neither individual nor household net worth). |
| **Salary & Income Growth** (`apps/api/src/routes/salary.ts`, `apps/api/src/routes/income-growth.ts`) | `salarySources` and `financialYearIncomes` filter strictly by `eq(..., userId)`. | Neither user sees salary revisions or FY income records entered by the other. |
| **Dashboard & Insights** (`apps/api/src/services/insights.service.ts`) | `getDashboardSummary`, `getMonthlyInsights`, `getYearlyInsights`, etc. filter by `eq(transactions.userId, userId)`. | User B's dashboard is empty on sign-up regardless of how much household data already exists. |

---

## 2. Proposed Solution: Option A — True Shared Household Workspace

Shift Wridhy's multi-user model from **"isolated user silos with one-way owner links"** to **"a shared Household workspace with individual user logins"**.

### Core Mental Model

- **Household (`householdId`)** is the primary tenant boundary for all shared financial data.
- **User (`userId`)** represents an authenticated login and owns personal credentials/connectors (e.g., `gmailConnections`, auth sessions).
- **Owner (`ownerId`)** represents a person/member within a `householdId` (used for attribution, expense splitting, individual net worth, individual salary/income, and "My View" vs. "Household View" filtering).
- When User B accepts an invite from User A for owner `"Priya"`, **User B joins User A's `householdId`** and their user account is bound to `"Priya"`'s `ownerId`. Everything User A already entered for `"Priya"` and the household is immediately available to User B on sign-up/login—and anything User B adds is immediately visible to User A.

---

### 3. Architecture & Schema Changes

> **Note:** Wridhy maintains both Postgres (`packages/db/src/schema.ts`) and SQLite (`packages/db/src/schema.sqlite.ts`) schemas, plus init/migration scripts (`packages/db/src/postgres-init.ts`, `packages/db/src/sqlite-init.ts`, `packages/db/drizzle/`). All schema changes must be mirrored across both dialects.

#### 3.1 New Tables

1. **`households`**
   - `id`: `uuid` PK
   - `name`: `text` (e.g., `"Rohan's Household"` or editable household name)
   - `createdByUserId`: `uuid` FK -> `users.id`
   - `createdAt`, `updatedAt`: `timestamp`

2. **`household_members`**
   - `id`: `uuid` PK
   - `householdId`: `uuid` FK -> `households.id` (`onDelete: 'cascade'`)
   - `userId`: `uuid` FK -> `users.id` (`onDelete: 'cascade'`, unique if a user belongs to 1 active household at a time, or support switching if multi-household is desired later)
   - `ownerId`: `uuid` FK -> `owners.id` (`onDelete: 'restrict'`) — links the login (`userId`) to their person profile (`ownerId`) inside the household
   - `role`: `text` (`'admin' | 'member'`)
   - `joinedAt`: `timestamp`

#### 3.2 Updates to Existing Tables

- **`owners`**:
  - Add `householdId` (`uuid` FK -> `households.id`, `notNull`).
  - Keep `linkedUserId` (or derive it from `household_members.userId`) and `gmailSyncShared` (opt-in per linked member).
  - Update `isDefault`: instead of a single global `"Self"` per `userId`, `"Self"` in the UI should dynamically resolve to the `ownerId` mapped to the currently logged-in `userId` in `household_members`!
- **Shared Financial Tables** — add `householdId` (`uuid` FK -> `households.id`, `notNull`, indexed), while retaining `userId` as `createdByUserId` / uploader audit metadata if needed:
  - `financial_accounts`
  - `statements`
  - `transactions`
  - `invoices`
  - `assets`
  - `liabilities`
  - `net_worth_snapshots`
  - `net_worth_drafts` (note: currently `ownerId` is `.unique()` — verify/scope uniqueness to `(householdId, ownerId)` or `(householdId)` for household-level drafts)
  - `financial_year_incomes`
  - `salary_sources`
  - `categories` (custom user categories: `householdId` nullable for system categories)
  - `categorization_rules` (`householdId` nullable for system rules)
  - `merchants` (custom user merchants: `householdId`)
- **Personal / Auth Tables** — keep scoped by `userId`:
  - `users`, `sessions`, `accounts`, `verifications`
  - `gmail_connections`, `gmail_processed_messages` (personal OAuth tokens remain private to `userId`; access by other household members continues to check `gmailSyncShared` on the member's `owners` row)

---

### 4. Invite, Sign-Up, and Linking Flow

1. **Default Household on Sign-Up:**
   - When a new user signs up normally (without accepting an invite), automatically create a `households` row, a default `owners` row (e.g., user's name), and a `household_members` row (`role: 'admin'`).
   - *(Note: If signing up via `/link-household?token=...`, either defer default household creation until invite acceptance or cleanly replace/merge the empty newly-created household when accepting the invite.)*
2. **Inviting a Household Member (`POST /v1/owners/:id/invite`):**
   - Inviter (User A) generates an invite token for an unlinked `owners` row (e.g., `"Priya"`).
   - Store `householdId` alongside `ownerId` and `createdByUserId` in `owner_link_invites`.
3. **Accepting an Invite (`POST /v1/owners/accept-invite`):**
   - Validate that `invite` is unexpired, unaccepted, and `invite.ownerId` is not already linked to another user.
   - Check if the accepting user (User B) already has data in their own solo household:
     - **Case 1 (Fresh sign-up / empty solo household):** Delete User B's empty auto-created household/owner and insert User B into `household_members` with `householdId = invite.householdId`, `ownerId = invite.ownerId`, `role = 'member'`. Update `owners.linkedUserId = userB.id` and `owners.gmailSyncShared = shareGmailSync`.
     - **Case 2 (User B already has existing data in another household):** Either block with a clear message (e.g., *"Your account already has financial data; merging households is not yet supported"*) or provide an explicit merge/migration path. Blocking non-empty merges in v1 avoids silent data loss or orphaned records.

---

### 5. API & Service Layer Changes

1. **Household Context Middleware (`apps/api/src/middleware/auth.ts` or new `household.ts`):**
   - After `authMiddleware` resolves `userId`, look up the user's active `household_members` record and attach `householdId` and `memberOwnerId` (the logged-in user's own `ownerId`) to Hono context (`c.get('householdId')`, `c.get('memberOwnerId')`).
   - Add a small helper (e.g., `getHouseholdContext(userId)`) so services and routes consistently resolve `(householdId, memberOwnerId)`.

2. **Route & Service Updates (Replace `eq(table.userId, userId)` with `eq(table.householdId, householdId)`):**
   - **Accounts (`accounts.ts`, `household-accounts.ts`):** All `financial_accounts` in `householdId` are visible. Decide whether family members can edit/delete each other's accounts or only their own (`account.userId === userId`). Keeping `isReadOnly` for accounts created by another `userId` (while still allowing statement uploads/viewing) is a safe default.
   - **Statements & Transactions (`statements.ts`, `statement-import.service.ts`, `transactions.ts`):** Query and import using `householdId`. Deduplication (`dedupHash` per `accountId`) automatically prevents duplicate imports when either partner syncs the same bank account.
   - **Invoices (`invoices.ts`):** Query `invoices` by `householdId`. Both User A and User B see all household invoices, and User B can filter/view their own share (`memberOwnerId`) inside any invoice.
   - **Net Worth (`networth.ts`):** Query `assets`, `liabilities`, `netWorthSnapshots`, and `netWorthDrafts` by `householdId`. Filtering by `ownerId` returns individual net worth (e.g., Priya's net worth), and omitting `ownerId` (`all`) returns the combined household net worth.
   - **Salary & Income Growth (`salary.ts`, `income-growth.ts`):** Query by `householdId`, filterable by `ownerId`.
   - **Insights & Dashboard (`insights.service.ts`, `dashboard-summary.ts`):** Query `transactions` and `financialAccounts` by `householdId`. Passing `ownerId = memberOwnerId` gives the logged-in user their personal dashboard; omitting `ownerId` gives the household dashboard.
   - **Owners (`owners.ts`):** List all `owners` in `householdId`. Mark the row matching `c.get('memberOwnerId')` as the current user (`isSelf: true` in the API response, rather than relying solely on `owners.isDefault`).
   - **Gmail (`gmail.ts`, `gmail.service.ts`):** `getEligibleConnections` checks `householdId` + `owners.gmailSyncShared = true` so either linked member can opt in to share Gmail statement sync with the household.

---

### 6. Frontend / UX Considerations

1. **Identity-Aware "Me" vs. "Household" Views:**
   - Currently, the UI treats `owner.isDefault` as "Self". In a shared household, `isDefault` is only true for the household creator (User A).
   - Update `GET /v1/owners` to return `isCurrentUser: boolean` (true when `owner.id === memberOwnerId`) so that when User B logs in, the UI highlights **User B** as "You" (for default filters, labels, and editing their display name).
2. **Net Worth, Invoices, Dashboard, Salary, Income Growth:**
   - No major structural UI changes needed because these pages already support `ownerId` filtering! Once the API returns `householdId`-scoped data, User B immediately sees:
     - **Invoices:** All household invoices and their individual split breakdown.
     - **Net Worth:** Both Household Net Worth (`All`) and their Individual Net Worth (filtered to their `ownerId`).
     - **Statements & Transactions:** All imported statements and categorized/split transactions.
3. **Profile → Household Tab (`HouseholdTab.tsx`):**
   - Show all household members, who is linked (`Linked · <Name>`), who the current user is (`You`), and allow the linked member to manage their own `gmailSyncShared` toggle or leave the household.

---

### 7. Data Migration & Backfill Plan

For existing databases with single-user data:
1. For every existing user in `users`:
   - Create a `households` row (`createdByUserId = user.id`).
   - Find their default `owners` row (`isDefault = true`) and create a `household_members` row (`householdId`, `userId`, `ownerId = defaultOwner.id`, `role = 'admin'`).
   - Update all `owners` where `owners.userId = user.id` to set `householdId`.
2. Backfill `householdId` on all existing rows in `financial_accounts`, `statements`, `transactions`, `invoices`, `assets`, `liabilities`, `net_worth_snapshots`, `net_worth_drafts`, `financial_year_incomes`, `salary_sources`, `categories`, `categorization_rules`, and `merchants` by joining on `userId -> household_members.householdId`.
3. For any **already-accepted** `owners.linkedUserId` from the legacy flow (where `linkedUser` has no data of their own): migrate them into the inviter's `household_members` row mapped to that `ownerId`.
4. Add `NOT NULL` constraints on `householdId` columns (except `categories.householdId` and `categorization_rules.householdId` where `NULL` means system default).
