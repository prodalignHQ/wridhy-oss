# Changelog — 2026-12-15

## feat/multiple-gmail

`4b702c7..d37236b` · compared with origin/main · 1 commit

Allow connecting multiple Gmail accounts per user and assigning inboxes to unlinked family profiles so both single-user standalone and multi-user household setups can sync statements from multiple family inboxes.

### Added
- **Connectors:** Connect multiple Gmail accounts per user, view the linked account count, and pause, resume, reconnect, or disconnect each inbox individually.
- **Connectors:** Assign connected Gmail accounts to unlinked family profiles (or connect an inbox directly for a family member from **Household Gmail Sources**), enabling family Gmail syncing in standalone/local mode without separate logins.
- **Statements:** Show multi-account Gmail sync status in the Statements banner and list scanned inboxes in the Gmail sync modal.

### Changed
- **Household:** Display assigned Gmail accounts on unlinked family member cards and show the shared inbox count when a linked member shares multiple Gmail accounts.
- **Connectors:** Prompt Google's account picker when adding a new Gmail connection and pre-select the matching account when reconnecting an expired connection.

### Fixed
- **Statements:** Match Gmail import results by connection ID as well as message ID and filename when scanning multiple inboxes, and avoid showing a "No Gmail accounts connected" notice when connected accounts only need reconnection.

### Upgrade notes
- **PostgreSQL:** If you run the API server outside the standalone binary (`pnpm --filter @wridhy/api dev` or `start`), apply the updated `gmail_connections` schema with `pnpm --filter @wridhy/db exec drizzle-kit push` before starting. Standalone binary startups apply the constraint drop, `owner_id` column, and `(user_id, google_email)` unique index automatically.
- **SQLite:** Existing SQLite databases are migrated automatically on startup to remove the single-connection `user_id` unique constraint while preserving existing connections and processed message history.
