# What is Wridhy

Read this before product or UX work. It covers intent and vocabulary, which the code does not show. For architecture and commands, see `CLAUDE.md`.

## The product

A personal and household finance app built around a **monthly review**, not daily tracking. Once a month the user imports bank and credit card statements, checks the categories, splits shared spending, and looks at where things stand. About an hour, then they close the app.

It is for people in India (rupees; ICICI and HDFC statements) who want this without handing bank logins to a third party: individuals first, then couples and families.

## The monthly loop

1. **Import** statements: file upload, or pulled from Gmail.
2. **Categorise**: rules and a merchant dictionary do most of it; the user fixes the rest.
3. **Assign owners**: whose spend is it, and in what split.
4. **Invoice**: pool the month's statements and see who spent what.
5. **Net worth**: update assets and liabilities, save the month's snapshot, and compare it with earlier months.
6. **Review**: insights on spending and income.

Alongside the loop, updated less often: salary history (employers and revisions) and yearly income (financial years, ITR, TDS).

## Words that mean something specific here

| Term | Meaning |
| --- | --- |
| Invoice | A monthly household spending report. **Not** a bill sent to a customer. Draft, then generated as a fixed snapshot |
| Statement month | The month a statement is counted in. A card bill for August spending is money that leaves in September |
| Owner | A person (or shared group) that spend is attributed to. Not necessarily a user with a login |
| Linked household member | An owner tied to a real account. Their accounts are visible read-only; Gmail statement sharing is opt-in by them |
| Transfer | Money moving between own accounts, including card bill payments. Not spend or income |

## Principles

- **Calm over engagement.** No spending alerts, no SMS scraping, no guilt.
- **No bank logins.** Data arrives as statements the user already has.
- **The user holds the data.** Self-hosted only: a single binary that runs offline (SQLite), or the user's own server (PostgreSQL). Both must keep working. We do not run a hosted service or store anyone's data.

## Not doing

A hosted service, bank API integrations, bill payments, investment trading, financial advice, tax filing.

## Which documents to trust

The code is the truth for what exists. `README.md` is public marketing copy and may describe more than is built.

## Open questions

Do not assume an answer to these.

- **Mobile.** `devdocs/01-mobile/proposal.md` is a draft.
