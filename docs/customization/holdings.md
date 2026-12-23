# Holdings sources

A **holdings source** tells the app what a household owns now (units, value, amount invested) and keeps the rows in Net Worth up to date. It is separate from an enrichment provider, which explains one bank payment.

Code lives in `packages/holdings` (pure: parsing, matching, rules) and `apps/api/src/services/holdings.service.ts` (Gmail, database). Households opt in under Settings → Connectors → Investments.

## What exists

| Source | Asset class | Coverage | Reads |
| --- | --- | --- | --- |
| `cas-mutual-funds` | mutual funds | `all` | The monthly CDSL CAS PDF, emailed from `eCAS@cdslstatement.com` with a subject starting `CDSL Consolidated Account Statement (CAS) across`. The PDF password is the PAN of the person the statement is for. |

## One PAN per person, given by that person

A household can hold several people's statements, and a PAN is personal. So each person adds their own PAN, and agrees to the statement being read, in their own **Profile**. It is stored encrypted in `integration_credentials` under `<source id>:<owner id>`, with the time of consent; withdrawing consent deletes it. Only an admin can do this for a family profile nobody logs in as (`mayActFor`).

A sync only touches people the requester may act for and who have consented: their own holdings, plus unlogged family profiles for an admin. A statement for anyone else, even in a shared mailbox, is left alone until that person syncs. Each statement is opened with the PAN of the member whose mailbox it arrived in, and its holdings go to that member. A refused PAN is marked for that person only.

## One source of truth per asset class

Every source declares a `coverage`:

- `all`: everything held under the investor's PAN, at every broker and fund house (a CAS).
- `account`: one platform's own account (a Zerodha or Groww API). Several can be on together and are added up; each holding sets `account` (for example `zerodha:AB1234`) so the same scrip at two brokers stays two rows.

A source with `coverage: 'all'` cannot be on together with any other source of the same asset class: it already contains what the others report, so the two would count holdings twice or disagree. `findHoldingsConflict` (`packages/holdings/src/conflicts.ts`) enforces this; `PUT /v1/holdings/sources` answers `409 SOURCE_CONFLICT` and the Investments menu greys the switch out with the reason.

Stocks follow the same rule: a stock CAS parser would be `coverage: 'all'`, and broker APIs `coverage: 'account'`.

## How a sync writes Net Worth

1. Newest matching email is found in the household's Gmail (sender address must match exactly, not just the display name), the PDF opened with the PAN, and parsed. The funds must add up to the statement's own Grand Total, otherwise nothing is written.
2. Each fund is matched to an existing row (`match.ts`): ISIN + folio, then folio + name, then ISIN, then a close name. A fund that fits two rows equally matches neither and is added.
3. A matched row gets the new value, units, NAV, invested amount, ISIN and folio. Its name, equity/debt tag, liquidity and notes are kept. An unmatched fund is added. Nothing is deleted: funds missing from the statement are listed in the result.
4. Running it again changes nothing.

**Backfill** (opt-in checkbox) also reads up to 12 months of older statements and corrects the mutual fund rows of net worth snapshots that already exist near each statement's date (within 16 days). It never creates a snapshot.

## Adding a source

1. Write `packages/holdings/src/providers/<name>.provider.ts` implementing `HoldingsProvider` (copy `cas-mutual-funds.provider.ts`) and list it in `registry.ts`.
2. Set `assetClass` and `coverage` honestly; the conflict rule follows from them.
3. Test it with `pnpm --filter @wridhy/holdings test`. Use made-up statements, never a real one (keep those in `.for_agents/`).

A source that is not read from Gmail (a broker API) needs a new `source.type` and a runner in the service, as with enrichers.
