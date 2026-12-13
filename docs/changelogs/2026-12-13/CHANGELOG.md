# Changelog — 2026-12-13

## readme

`6067aaa..fe341ff` · compared with `6067aaa` · 54 commits

MoMoney is now Wridhy. This release adds Gmail statement sync, Google sign-in,
household account linking and snapshot comparison, and redesigns most screens.

### Breaking changes

- **Name:** The app, packages (`@momoney/*` → `@wridhy/*`), binary (`momoney` → `wridhy`) and Docker container names have changed. Scripts and custom code that use the old names need updating.
- **Duplicate detection:** The full description is now compared, not only its first 50 characters. Re-importing an already imported statement can duplicate transactions with longer descriptions.
- **Settings:** The `/settings` and Household pages are gone. Their contents are in the profile window, opened from your name in the sidebar.
- **Categories:** "Uncategorized" is no longer a category. A transaction without a category is simply uncategorized.

### Added

- **Gmail sync:** Connect Gmail with read-only access, scan a month for statement PDFs, match them to accounts and import them.
- **Sign-in:** Sign in or sign up with Google, when the server is configured for it.
- **Household:** Invite a household member to link their own account. You can then view their bank and card accounts and import statements into them, and they can choose to share their Gmail sync.
- **Profile:** Edit your name, email and avatar, manage accounts, household, connectors and appearance, and delete your user account (not available in local mode).
- **Accounts:** Edit accounts, and store card variant, first and last digits, full number and statement password. The number and password are encrypted.
- **Statements:** Import ICICI credit card statements as CSV or PDF, and open password-protected PDFs.
- **Statements:** Change a statement's month, and see which transactions it imported and which it skipped, with reasons.
- **Net worth:** Compare two snapshots.
- **Invoices:** Income is now tracked alongside spending and investments, and invoices have new detail, analysis and export views.
- **Categories:** Create a category from the category picker.
- **Rules:** After changing a transaction's category, create a rule from the notification.

### Changed

- **Design:** New colours and fonts across the app and landing page.
- **Dashboard:** Rebuilt around monthly spending, category changes and net worth, for the whole household or one person.
- **Transactions:** New filters, category picker and owner picker.
- **Month selection:** Month controls have previous and next arrows.
- **PDF exports:** New fonts, and amounts use the ₹ symbol.
- **Statements:** A statement is filed under the month of its latest transaction unless you choose another.
- **Sign-in:** After logging in you return to the page you were trying to open.
- **Docs:** New README with demo videos, and updated installation and configuration guides.

### Fixed

- **Statements:** Identical transactions within one statement are now all imported instead of being treated as duplicates.
- **Invoices:** Categorized credits, such as refunds received by UPI or NEFT, are no longer treated as internal transfers.
- **Transactions:** A row keeps its account details after you edit it.

### Upgrade notes

- **Back up your database first.** Startup migrations remove "Uncategorized" categories and any rules that assign them.
- **Dependencies:** Run `pnpm install`.
- **PostgreSQL:** Run `pnpm --filter @wridhy/db exec drizzle-kit push` to add the new tables and columns. This also applies to the standalone binary with PostgreSQL, whose startup setup does not create all of them.
- **SQLite:** New tables and columns are added at startup.
- **Existing data:** A database at `~/.momoney/momoney.db` is still used if there is none at `~/.wridhy/wridhy.db`. `MOMONEY_LOCAL_MODE` still works; the new name is `WRIDHY_LOCAL_MODE`.
- **Docker:** The PostgreSQL container is now `wridhy_postgres`. Database name and credentials are unchanged.
- **Google features (optional):** Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `GOOGLE_REDIRECT_URI`, and `WEB_URL` if the web app is not at `http://localhost:3000`. See `docs/configuration.md`.
- **Encryption:** Stored Gmail tokens, account numbers and PDF passwords are encrypted with `ENCRYPTION_KEY`, or `BETTER_AUTH_SECRET` if unset. Set one before saving any, and keep it: changing it makes them unreadable.

## household

`48e8f89..027925d` · compared with `origin/main` · 2 commits

A household is now one shared workspace: members sign in with their own logins
and see the same data. Invoices also work out who owes whom.

### Breaking changes

- **Household:** An accepted invite now gives the member full access to view and edit the household's accounts, statements, transactions, invoices, net worth, salary and income, not only to share their own accounts and Gmail.
- **Categories and rules:** Each household has its own copy of the default categories and rules. None are shared between households.
- **Accounts:** Linked members' accounts are no longer read-only, and `isReadOnly` is gone from the accounts API.
- **Seeding:** The `db:seed` script is removed. Defaults are added to every new household.

### Added

- **Household:** Invite someone to join as a person in your household. Admins can remove a member's access, and members can leave; what they entered stays with the household.
- **Invoices:** A Settle Up section shows who pays whom and the transactions behind each amount, on screen and in the PDF.
- **Invoices:** Assign every unassigned transaction in a draft to its account holder. Joint accounts are left as they are.
- **Accounts:** Choose who holds each account, or mark it joint. The account list is grouped by holder.

### Changed

- **"You":** "Mine", "You" and "(Self)" now mean the logged-in person, and new accounts and net worth entries start on them.
- **Rules:** "System Rules" are now "Default Rules", and can be edited, switched off or deleted.
- **Household:** Only admins can invite, and only the newest invite link for a person works.

### Fixed

- **Splits:** Equal shares now add up exactly to the transaction amount.
- **SQLite:** A failed operation is now rolled back instead of being left half saved.
- **Categories:** Deleting a category only changes your own household's invoices, rules and merchants.
- **Categories:** Core categories can no longer be renamed or change type.

### Security

- Category IDs sent by the app are now checked against the household.

### Upgrade notes

- **Back up your database first.** At startup, existing data is moved into households and the shared categories and rules are replaced by per-household copies.
- **PostgreSQL:** Run `pnpm --filter @wridhy/db exec drizzle-kit push` before starting the API. The standalone binary adds the household tables and columns itself.
- **SQLite:** New tables and columns are added at startup.
- **Previously linked members:** A linked member with no data of their own is moved into the inviter's household and can then see and edit everything in it. Others keep their own household, and only their Gmail sharing carries over. Review your links before upgrading.
- **Invites:** Unaccepted invite links are deleted. Send new ones.
- **Invoices:** Regenerate invoices generated before this change to see who owes whom.
