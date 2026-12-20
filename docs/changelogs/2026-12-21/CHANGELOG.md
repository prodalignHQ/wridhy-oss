# Changelog — 2026-12-21

## food

`1a3c706..8ae0a9c` · compared with origin/main · 2 commits

Food-order transactions from Swiggy and Zomato can now show the restaurant, the items ordered and the bill. The details are read from each vendor's order email in your connected Gmail accounts, once you opt in.

### Added

- **Order details:** a transaction paid to Swiggy or Zomato shows an (i) icon. It opens the restaurant, its address, the items with quantities and prices, fees, taxes and discounts, the payment method and the total paid. The restaurant name also appears under the description.
- **Order details on invoices:** the same (i) icon and restaurant name appear on draft and generated invoices.
- **Opt-in per vendor:** In Settings, Connectors now opens into "Email" and "Food Delivery Orders" in the left menu. Swiggy and Zomato are switched on or off under Food Delivery Orders, which is greyed out with a "No email connected" notice until an email is connected. A new kind of vendor, such as groceries, gets its own sub-menu without further UI work. Only emails from the vendor's own sender are searched, and only the parsed order is saved, not the email.
- **Fetch order details:** a new "Order details" button on Transactions takes a date range and adds details to transactions that are already imported. It reports orders found, transactions updated, orders with no matching transaction, and less certain matches.
- **Automatic on import:** after a statement upload or a Gmail statement import, households that opted in get order details for the imported period. It never fails or blocks an import, waits at most 25 seconds, and shows a "Added order details to N transactions" message.
- **Matching:** an order is paired with the bank debit that names the vendor, has the same amount (within ₹1, or the card part of a split payment) and is dated from 1 day before to 4 days after the order. Weaker matches are marked and the popover asks you to check them.
- **Zomato prices:** item prices come from the restaurant invoice PDF attached to the email. Delivery, platform fees and other charges are shown as one remaining line.
- **Extensible vendors and categories:** a new `@wridhy/enrichers` package holds the vendor parsers and the matcher. Adding a vendor is one provider file and one line in its registry. Adding a kind of vendor (shopping, vehicles…) is one entry in its categories list; the Connectors menu, icon and switches appear without any web change.
- **Extra order facts:** an order can carry label/value details beyond items and charges (a vehicle number, litres of fuel). They show in the popover.
- **Developer guide:** `devdocs/guides/02-enrichers/README.md` explains how to write an enricher, with a worked example, a `try` command that runs a provider on a saved `.eml`, and a ready prompt for AI agents.
- **API:** `GET` and `PUT /v1/enrichment/providers` (the `GET` also returns the categories), `POST /v1/enrichment/run` and `GET /v1/enrichment/transactions/:id`. Transaction and invoice responses now include an `enrichment` field, and statement upload and Gmail import responses include an `enrichment` summary.

### Changed

- **Gmail:** the token, connection and message helpers in the Gmail service are now exported so enrichment can reuse them. No change in behaviour.

### Upgrade notes

- **Database:** adds the `transaction_enrichments` table and a `households.enrichment_providers` column, in both the PostgreSQL and SQLite schemas. The runtime init creates both on start. With PostgreSQL you can also run `pnpm --filter @wridhy/db exec drizzle-kit push`.
- **Dependencies:** run `pnpm install`. There is a new workspace package, `@wridhy/enrichers` (uses `pdf-parse`), and the API now depends on it.
- **Gmail:** no new scope, so nobody has to reconnect. Order details need at least one connected Gmail account.
- **Tests:** `pnpm --filter @wridhy/enrichers test`.
