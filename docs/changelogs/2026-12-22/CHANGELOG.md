# Changelog — 2026-12-22

## blinkit

`a848a3e..4892047` · compared with origin/main · 1 commit

Adds Blinkit order details (items, quantities, bill) to matching bank transactions. Blinkit orders are read by your own browser from the Blinkit site through a Sync bookmark, because the server cannot sign in to Blinkit.

### Added
- **Connectors:** New "Grocery & Quick Commerce" category with a Blinkit connector.
- **Sync:** Browser-synced vendors get a Sync page (`/sync/<vendor>`) and a bookmark to drag to your bookmarks bar. Click it while on the vendor's site to read orders for a date range, skip ones already attached, and send them to Wridhy.
- **Enrichment API:** `GET /v1/enrichment/providers/:id/synced` lists order ids already attached in a range. `POST /v1/enrichment/providers/:id/push` accepts records read by the browser (25 MB body limit, capped record count). Records go through the vendor's own parser and are scoped to your household.
- **Enrichment:** A vendor can mark orders as one payment. Orders that match no transaction one by one are matched together as a single order, with items and totals added up. Blinkit uses this when a cart is split across stores but charged once.
- **Enrichers:** A third source type, `browser`, next to `gmail` and `api`.

### Changed
- **Connectors:** A category with no email-based vendor no longer asks for a connected mailbox. The backfill card is hidden for categories that only have browser-synced vendors.
- **Demo videos:** The Order Details clip now uses the Connectors backfill card. New clip for browser sync, recorded against a labelled stand-in for the vendor's site. The demo seed gains two Blinkit transactions.
- **Docs:** `docs/customization/enrichers.md` and `CLAUDE.md` describe browser sources.

### Upgrade notes
- No database migration. `transaction_enrichments.source_type` can now also hold `browser`. It is a text column, so no `drizzle-kit push` is needed.
- No new environment variables or dependencies.
