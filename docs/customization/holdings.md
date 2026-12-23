# Writing a holdings source

A **holdings source** tells the app what a household owns now (units, value, amount invested) and keeps the rows in Net Worth up to date: a monthly statement emailed to you, or a broker's API. The CDSL CAS (mutual funds) and Zerodha (stocks) ship. It is separate from an enricher, which explains one bank payment (see [enrichers.md](./enrichers.md)).

This guide is for developers, and for AI agents working on their behalf. It covers:

1. [How it fits together](#how-it-fits-together)
2. [What exists](#what-exists)
3. [Add a source (the short path)](#add-a-source-the-short-path)
4. [The provider contract](#the-provider-contract)
5. [Reading from the mailbox (a PDF statement)](#reading-from-the-mailbox-a-pdf-statement)
6. [Reading from a broker's API](#reading-from-a-brokers-api), with and without a daily login
7. [Your own setup screens](#your-own-setup-screens)
8. [Credentials, consent and who may sync whom](#credentials-consent-and-who-may-sync-whom)
9. [What the app does with what you return](#what-the-app-does-with-what-you-return)
10. [Identity and matching](#identity-and-matching)
11. [One source of truth per asset class](#one-source-of-truth-per-asset-class)
12. [Backfill](#backfill)
13. [Worked examples](#worked-examples)
14. [Try it, test it](#try-it-test-it)
15. [Pitfalls](#pitfalls)
16. [Ask an AI agent to write it](#ask-an-ai-agent-to-write-it)

## How it fits together

```
 PROVIDER (yours, packages/holdings/src/providers/<name>.provider.ts)
   declares   words shown on screen, its own setup screens, what it covers
   implements sync(ctx) for ONE person ──▶ HoldingsStatement[]   (newest first)
                    ▲                              │
   ctx gives:       │                              ▼
   credentials, a timed fetch,        APP (apps/api/src/services/holdings.service.ts)
   mail.findPdfs(), loginResult        matches each holding to a Net Worth row,
                                       updates it or adds one, saves any credentials
                                       you hand back, and (if asked) corrects snapshots
```

**A provider owns its whole flow**: what it asks the person for, where it reads from, how it signs in, and what it says about itself. The app runs `sync` for each person and writes what comes back. It knows no source by name, and neither does any screen: every word in Settings and Profile comes from the provider's declarations. So a new source is **one file plus one line in `registry.ts`**.

Code lives in `packages/holdings` (providers, parsing, matching, rules) and `apps/api/src/services/holdings.service.ts` (the generic runner). Households opt in under Settings → Connectors → Investments; each person adds their own credentials in their **Profile**.

## What exists

| Source | Asset class | Coverage | Reads |
| --- | --- | --- | --- |
| `cas-mutual-funds` | mutual funds | `all` | The monthly CDSL CAS PDF, emailed from `eCAS@cdslstatement.com` with a subject starting `CDSL Consolidated Account Statement (CAS) across`. The PDF password is the PAN of the person the statement is for. |
| `zerodha-stocks` | stocks | `account` | Zerodha's Kite Connect API (`GET /portfolio/holdings`), with the API key and secret of the person's own app from developers.kite.trade. Needs a sign-in each day, and no mailbox. |

Two more are in `packages/holdings/examples/` as worked examples and are **not registered**: `example-broker` (an API with a plain key) and `example-statement` (a PDF with a password).

## Add a source (the short path)

1. Copy the closest provider: `examples/example-statement.provider.ts` (PDF in the mailbox), `examples/example-broker.provider.ts` (API with a key that does not expire), or `src/providers/zerodha-stocks.provider.ts` (API with a daily sign-in).
2. Save it as `src/providers/<name>.provider.ts`, change the declarations and `sync`, and list it in `src/registry.ts`.
3. Add `test/<name>.test.ts` with **made-up** data (see [Try it, test it](#try-it-test-it)).
4. `pnpm --filter @wridhy/holdings test` and `pnpm type-check`.

Nothing else changes: not the API, not the web app, not the database.

## The provider contract

`HoldingsProvider` is in `packages/holdings/src/types.ts`. Every field is read by the app, so none is optional unless marked.

**Identity and coverage**

| Field | Meaning |
| --- | --- |
| `id` | Stable. Stored in the household's opt-in list and in `integration_credentials` keys, so never rename it after release |
| `displayName`, `description` | The name and one-sentence pitch in Settings |
| `assetClass` | `'mutual_fund'` or `'stock'`. Decides which Net Worth rows it may touch |
| `coverage` | `'all'` or `'account'`. Set it honestly: [it drives a rule](#one-source-of-truth-per-asset-class) |

**What the screens say** (plain text; no markup)

| Field | Shown as |
| --- | --- |
| `howItWorks` | A line under the description, e.g. which mails it reads |
| `needs` | Short lines on what to have ready ("A Zerodha account"). Shown on the first screen of setup |
| `consentText` | The sentence a person agrees to before their credentials are saved. Say what is read and used, and that it can be withdrawn |
| `readsFrom` | Fills "No ___ was read.": `statement`, `account` |
| `credentialsNoun` | What a person gives: `PAN`, `API keys` (plural reads as plural in messages) |
| `backfillLabel` | What the "also correct past snapshots" box promises, in your words |

**What it needs**

| Field | Meaning |
| --- | --- |
| `setup` | The source's own "Set me up": an ordered list of screens. See [Your own setup screens](#your-own-setup-screens) |
| `validateCredentials(values)` | A message when the values are unacceptable, else `null`. Runs on save |
| `normalizeCredentials?(values)` | Cleans values before they are validated and stored (capitals for a PAN). Optional |
| `needsMailbox` | `true`: the app requires a connected mailbox and gives you `ctx.mail`. `false`: no mailbox needed, and Settings does not nag about one |
| `login?` | A step the person completes on the source's own site first: `{ label, help, url(credentials) }`. See [daily login](#an-api-that-needs-a-sign-in-each-day) |
| `backfillMaxDays` | How far, in days, a snapshot may sit from the data you read for it when backfilling |

**What it does**

```ts
sync(ctx: HoldingsSyncContext): Promise<HoldingsSyncOutput>
```

`ctx` (one person):

| Field | Meaning |
| --- | --- |
| `owner` | `{ id, name }` of the person, for messages |
| `credentials` | What they saved, plus anything you stored earlier (a session). **Never sent to the browser** |
| `backfill` | They asked to also correct past snapshots: read older data if you have any |
| `loginResult` | What your `login` step returned, when they just completed it. Else `null` |
| `fetch` | Use it for every HTTP call: it has a timeout. Hand-rolled `fetch` has none |
| `mail.findPdfs({ sender, subjectPrefix, limit, after })` | PDF attachments, newest first, from this person's mailboxes. `sender` must match the address exactly (not a display name). Without `needsMailbox` it finds nothing |

Return:

| Field | Meaning |
| --- | --- |
| `statements` | `HoldingsStatement[]`, newest first. The first updates Net Worth; the rest only matter when backfilling. Empty when nothing was read |
| `problems` | Strings shown to the person as they are. **Never put a secret, URL or header in one** |
| `loginRequired?` | The person must complete `login` first. The UI then says so |
| `credentialsRefused?` | The saved credentials do not work (a wrong PAN, a revoked key). They are marked refused and **not retried** until the person enters them again |
| `credentials?` | Replaces what is stored, e.g. to keep a session token or drop a dead one. Start from `{ ...ctx.credentials }` so what the person saved is kept |

**Handle your own failures and report them in `problems`.** An exception that escapes is logged and shown as "Could not sync … Try again later", which tells the person nothing useful.

A `HoldingsStatement` is `{ asOf: Date, holderName: string | null, holdings: ParsedHolding[] }`; a `ParsedHolding`:

| Field | Meaning |
| --- | --- |
| `assetClass` | Same as the provider's |
| `name` | What Net Worth shows for a new row. A broker may only know a trading symbol; that is fine |
| `isin` | The most reliable identity. Always set it; drop a row you cannot give one |
| `folio` | Mutual funds: the folio. `null` for shares |
| `schemeCode` | The AMC's or exchange's own code (a trading symbol). Lets a row typed in as `INFY` be found |
| `account` | **Broker accounts only**: which account holds it, e.g. `zerodha:AB1234`. `null` for a PAN-wide source |
| `units`, `nav` | Quantity, and the price of one unit on `asOf` |
| `invested` | What was put in, in rupees, or `null` when the source does not say (then what the person typed is kept) |
| `value` | Worth on `asOf`, in rupees |

## Reading from the mailbox (a PDF statement)

Set `needsMailbox: true`. The app opens the person's mailboxes (handling tokens, sharing and reconnects) and you ask:

```ts
const found = await ctx.mail.findPdfs({ sender: SENDER, subjectPrefix: SUBJECT_PREFIX, limit, after })
```

Then for each one: `await f.load()` (the bytes), `pdfToText(bytes, password)` from `../pdf.js`, and your own parser over the text. Which mailboxes are searched is the app's business: each belongs to a household member, and what is found in it is that member's.

**See what your parser will receive** before writing it:

```bash
pnpm --filter @wridhy/holdings text <file.pdf> [password]
```

It prints the text one numbered line at a time. Statements wrap cells over lines, split an ISIN across a break and repeat page headers inside a table; real layouts are the reason the CAS parser has tests for exactly those.

Parse rules that have bitten before:

- **Find things by what they say** (an ISIN, "as on", a column heading), not by line number.
- **Throw `HoldingsParseError` on text you do not understand, and when the rows do not add up to the statement's own total.** A half-read statement written to Net Worth is worse than none.
- **Throw `HoldingsPasswordError`** (`pdfToText` does it for you) when the PDF refuses the password.
- In `sync`, catch both: a password refusal is `problems` plus a `refused` count, a parse error is `problems` alone. Set `credentialsRefused` only when **every** statement was refused, since one odd file does not make a PAN wrong. `cas-mutual-funds.provider.ts` does exactly this.
- Do not use any statement from a real person in a test or a commit. Keep them in `.for_agents/`, which is untracked.

## Reading from a broker's API

Set `needsMailbox: false` and call the broker with `ctx.fetch`. Keep the **translation of the response into holdings in a pure function** (`parseXHoldings(json, asOf)`) so it is tested without a network.

- **Status codes.** `401`/`403` on a key that cannot expire: return `credentialsRefused: true`. Anything else that fails: return a `problems` line and **no** `credentialsRefused`, or one outage locks the person out.
- **Quantity.** Add everything the person owns: settled, bought but not yet delivered, and pledged. Read the broker's documentation for which fields those are, and merge the same ISIN listed twice (two exchanges, two lots) into one holding with a weighted average price.
- **Drop what cannot be kept**: nothing held, or no ISIN. Do not throw.
- **`account`**: set it, e.g. `broker:<client id>`. It keeps the same share at two brokers as two rows.
- **`schemeCode`**: set it to the trading symbol so a row typed in as `INFY` is adopted rather than duplicated.
- **`invested`**: `units × average price`.

`examples/example-broker.provider.ts` is the whole thing for a key that does not expire.

### An API that needs a sign-in each day

Some brokers (Zerodha) issue a token only after the person signs in on the broker's own site, and it dies within a day. Declare `login`, and handle the flow in `sync`:

```ts
login: {
  label: 'Log in to Zerodha',                       // the button
  help: 'Sign in, then paste the address you land on…',
  url: (credentials) => `https://…/login?api_key=${encodeURIComponent(credentials['apiKey'] ?? '')}`,
},
```

The screens show a button that opens `url(credentials)` (built on the server, from the saved keys), a box for the person to paste what they land on, and **Sync with this login**. In `sync`:

1. If `ctx.loginResult` is set, exchange it for a session, and return `credentials: { ...ctx.credentials, accessToken, … }` so the session is stored, encrypted, beside the keys.
2. Else if the stored session is still valid, use it.
3. Else return `{ statements: [], problems: ['Log in to … for <name> to sync.'], loginRequired: true }`.
4. If the broker says the session is no longer accepted, return `loginRequired` **and `credentials` without the session**, so the dead token is not tried again.

A login result is one-time and short-lived: never store it, and never put it in a `problems` line. `zerodha-stocks.provider.ts` is the worked example: it checksums the request token, keeps the token until 6 AM IST (`kiteSessionExpiry`) with a minute of margin, and has tests for each of the four steps with a fake `fetch`.

## Your own setup screens

Each source brings its own "Set me up". Setting up is a dialog that walks one person through it, one idea per screen, and **you only write the middle**:

```
Welcome  →  your screens (setup)  →  Allow access  →  Sign in (if you declared `login`)  →  first sync  →  Done
 app            you                     app                     you / app                      app          app
```

- **Welcome** shows your `description`, your `needs` ("Have ready": a Zerodha account, a PAN…) and `howItWorks`.
- **Your screens** are `setup`, below.
- **Allow access** shows your `consentText` and the backfill choice, saves, and starts the first sync.
- Once connected, the same dialog is where the person syncs, signs in again, changes their setup or withdraws.
- The settings page only shows a row per person with a status and one button, so keep `description` to a sentence or two.

Nothing in the web app or the API names your source, so a plugin that adds a provider adds its onboarding too.

```ts
needs: ['A Zerodha account', 'A Kite Connect app (about 2 minutes to create)'],
setup: [
  {
    kind: 'guide',
    title: 'Create your Kite Connect app',
    lead: 'Zerodha only shares holdings with an app you register. It takes about 2 minutes, once.',
    steps: ['Open the developer console and sign in.', 'Choose “Create new app”.', 'Paste the redirect URL below, and save.'],
    copy: [{ label: 'Redirect URL', value: 'http://127.0.0.1' }],
    note: 'Zerodha charges a monthly fee for Kite Connect.',
    links: [{ label: 'Open the developer console', url: 'https://developers.kite.trade/apps' }],
  },
  {
    kind: 'fields',
    title: 'Paste your app’s keys',
    fields: [
      { key: 'apiKey', label: 'API key' },
      { key: 'apiSecret', label: 'API secret', secret: true },
      { key: 'region', label: 'Region', type: 'select', advanced: true, default: 'in', options: [{ value: 'in', label: 'India' }, { value: 'us', label: 'US' }] },
    ],
  },
],
```

**Write each screen for someone who has never seen the other site.** One job per screen; a one-sentence `lead`; at most four or five short imperative `steps` (they are numbered for you); anything to type elsewhere goes in `copy` so there is a button for it; a fee or a warning goes in `note`.

| Screen | What it is |
|---|---|
| `guide` | `title`, then any of: `lead` (one sentence), `steps` (numbered), `copy` (values with a copy button), `note` (a quiet heads-up), `links` (buttons that open in a new tab) |
| `fields` | `title`, an optional `intro`, and any number of fields. Use several `fields` screens when the questions are different ideas |

A field is `{ key, label, type?, options?, default?, secret?, help?, placeholder?, optional?, advanced?, uppercase? }`.

| Field | Meaning |
|---|---|
| `type` | `text` (the default), `select` (needs `options`), or `toggle` (stored as `"true"` / `"false"`) |
| `secret` | Text only. Masked as typed, stored encrypted, and **never shown back** |
| `default` | Pre-filled, and used when left out |
| `optional` | May be left blank. A field without it is required |
| `advanced` | Tucked under "More options" on its screen: for settings most people leave alone |
| `uppercase` | Capitalised as typed (a PAN) |

**Secrets and settings.** A field that is not `secret` is a *setting*: stored the same way, but shown back so the person sees what they chose when they change it. A saved secret is never returned. When someone changes their setup, a blank secret **keeps** what is saved, so changing one setting does not mean retyping a key. Values that were *refused* are not kept: they have to be typed again. Everything saved reaches `sync` in `ctx.credentials`, so `ctx.credentials['region']` is how a setting reaches your code (see `backfillMonths` in `cas-mutual-funds.provider.ts`).

Checked when the app starts, so a broken plugin fails there and not in front of a person:

- Keys are unique within a source; `consentedAt`, `accessToken`, `sessionUserId`, `sessionExpiresAt` are reserved for the app.
- A `select` has `options`, and its `default` is one of them. A `toggle`'s default is `"true"` or `"false"`.
- The server refuses a value that is not one of a select's options, and any key you did not declare.
- `validateCredentials(values)` still runs on save, for rules a field cannot say (a PAN's shape). `normalizeCredentials` cleans first.

**The sign-in** is not part of `setup`: it is `login`. After consent the dialog shows a button that sends the person to the site; when they have signed in the site must redirect to the app's **callback page**, `<app address>/holdings/callback`, which finishes the login with the address it was sent (your `sync` gets it as `ctx.loginResult`) and puts the person back on the dialog's last screen. It comes back whenever a sync needs it. Tell the person to register that redirect URL: in a `guide` screen's `copy`, write the value as `{callbackUrl}` and the app fills in its own address, so the same plugin works on localhost and on a server. A "paste the address" box stays as a fallback for a redirect registered somewhere else.

What a source cannot do is draw its own screen: setup is data, so it looks and behaves the same in every build. If you need a screen kind that does not exist (a file upload, say), that is a change to `SetupDialog`, once, for every source.

## Credentials, consent and who may sync whom

Credentials are personal (a PAN, a broker's keys), and a household can hold several people's. So **each person adds their own, with consent, in their own Profile**. They are stored encrypted in `integration_credentials` under `<provider id>:<owner id>`, with the time of consent; withdrawing consent deletes them. Only an admin can do this for a family profile nobody logs in as (`mayActFor`).

A sync only touches people the requester may act for and who have consented. Someone else's holdings, even in a shared mailbox, are left alone until that person syncs. A refused credential is marked for that person only.

What this means for you:

- The values you get in `ctx.credentials` are one person's. You never see another's.
- Declare only the fields you need. Unknown fields are refused when saving, so a stray value never ends up in the encrypted blob.
- `consentText` is what they agree to: read it as a promise, and keep it true.
- Stored values are **never** returned to the browser, and your `problems` and logs must not contain them either.

## What the app does with what you return

For each person with credentials and consent, the app calls `sync`, then:

1. Saves `credentials` if you returned them; marks the person's credentials refused (and says so) if `credentialsRefused`.
2. Takes `statements[0]` and matches each holding to an existing row of the same asset class, scoped to that person (rows with no owner belong to the default owner).
3. A matched row gets the new value and the keys the Net Worth table reads. Its name, equity/debt tag, liquidity and notes are kept, and so is a typed-in `investedAmount` when `invested` is `null`. An unmatched holding is added.
   - **Stocks**: `quantity`, `ltp`, `averageBuyPrice`, `investedAmount`, plus `isin`, `schemeCode`, `account`.
   - **Mutual funds**: `units`, `nav`, `investedAmount`, `folioNumber`, plus `isin`, `schemeCode`, and a category guessed from the name.
   - Both: `source` (your `id`) and `asOf`.
4. **Nothing is deleted.** A row you did not list is reported in the result and left alone. For a source with `coverage: 'account'` only rows an earlier sync of the same source wrote are reported (the rest are held elsewhere).
5. Running it again changes nothing.

## Identity and matching

`match.ts` pairs each holding with the row it describes, from the strongest evidence down:

1. ISIN and folio, 2. folio and a similar name, 3. ISIN alone (exactly one candidate), 4. the trading symbol (stocks, via `schemeCode` or a row named by it), 5. a very similar name, for rows typed in by hand.

Safety rules that make it trustworthy, and that your data must not undermine:

- **Each row is used for at most one holding.** An ambiguous name matches neither, and the holding is added: adding is safer than overwriting the wrong row.
- **A row synced from one `account` is never taken over by another.** A row with no `account` (typed in, or from a PAN-wide source) can be adopted by the first account that claims it.
- **Provide `isin` always.** Without it a holding falls to name matching, which is the least reliable.

## One source of truth per asset class

Every source declares a `coverage`:

- `all`: everything held under the investor's PAN, at every broker and fund house (a CAS, a depository statement).
- `account`: one platform's own account (a Zerodha or Groww API). Several can be on together and are added up; each holding sets `account` (for example `zerodha:AB1234`).

A source with `coverage: 'all'` cannot be on together with any other source of the same asset class: it already contains what the others report, so the two would count holdings twice or disagree. `findHoldingsConflict` (`packages/holdings/src/conflicts.ts`) enforces this; `PUT /v1/holdings/sources` answers `409 SOURCE_CONFLICT` and the Investments menu greys the switch out with the reason. Nothing to do on your side except declare `coverage` correctly.

## Backfill

An opt-in checkbox (worded by your `backfillLabel`) that also corrects **past net worth snapshots**. For each snapshot that already exists within `backfillMaxDays` of a statement, the rows of this asset class are replaced with that statement's values. It **never creates** a snapshot (one made from a statement alone would show a net worth with everything else missing).

What you do about it:

- A source that has history (a CAS has a year of monthly statements): when `ctx.backfill`, return older statements too, newest first, and set `backfillMaxDays` to about half the gap between them (CAS: 16 days for monthly).
- A source that has none: return only today's, set `backfillMaxDays: 1`, and say so in `backfillLabel`. **Do not invent history.** Zerodha's API, for instance, exposes no past holdings, so its backfill only brings the snapshot of the same day in line.

## Worked examples

Both are type-checked and tested, and not registered, so they never appear in the app.

- **`examples/example-statement.provider.ts`**: a made-up depository that emails a PDF locked with the PAN. Shows `needsMailbox`, `findPdfs`, `pdfToText`, a pure parser that reconciles with the statement's total, and the refusal logic.
- **`examples/example-broker.provider.ts`**: a made-up broker with a bearer API key. Shows `ctx.fetch`, status handling, `account` and `schemeCode`.
- **`src/providers/zerodha-stocks.provider.ts`**: the real thing with a daily login (checksum, session kept in `credentials`, expiry).

To try an example for real, import it in `registry.ts` locally and turn it on in Settings. Do not commit that.

## Try it, test it

```bash
# See the text of a statement as the parser will
pnpm --filter @wridhy/holdings text .for_agents/<name>/statement.pdf <password>

# Tests (node:test through tsx)
pnpm --filter @wridhy/holdings test
pnpm type-check
```

A provider test has three parts, and `test/holdings.test.ts` and `test/examples.test.ts` show each:

1. **The parser on made-up text or JSON.** Anonymised copies of the real layout: made-up names, ISINs, folios, ids. Include the awkward parts (wrapped cells, a split ISIN, a page break, a row to drop).
2. **`sync` with a fake `fetch`** (status codes, a refused key, an outage, a login result, an expired session) **or a fake `mail`** (nothing found, a non-PDF attachment, a wrong password). Never call a real API in a test.
3. **Matching**, when your data has a quirk: that your holdings find the row typed in by hand, and that two accounts stay apart.

## Pitfalls

- **Real data in the repo.** Statements and API responses hold names, PANs and balances. Keep them in `.for_agents/` and commit only made-up copies.
- **Secrets in `problems`, logs or errors.** A request URL or `Authorization` header in a message ends up on screen. Say what happened, not what was sent.
- **Throwing instead of reporting.** An escaped exception becomes "try again later". Return `problems`.
- **Marking credentials refused too eagerly.** A timeout, a 500 or one unreadable PDF is not a wrong key. Only an explicit refusal (or every statement refused) is.
- **A wrong `coverage`.** `all` on a single broker blocks every other source of that class; `account` on a PAN-wide statement double-counts.
- **No `account` for a broker.** Two brokers holding the same share would collapse into one row.
- **Half a statement.** If the rows do not add up to the statement's total, throw `HoldingsParseError`. Never write a partial read.
- **Inventing history for backfill.** Return what the source really has.
- **Renaming an `id`.** It keys stored credentials and the household's opt-in list: a rename silently disconnects everyone.
- **A new asset class.** Only `'mutual_fund'` and `'stock'` are written to Net Worth. Another means teaching `holdingMetadata` and `newAssetFields` in `holdings.service.ts` what its row looks like, plus its table in the web app.
- **A new kind of data access.** If your source needs something the context does not offer (say, an email's plain-text body), extend `HoldingsSyncContext` in `types.ts` and implement it in `holdings.service.ts`. That is the one case that touches the app, and it helps every later source.

## Ask an AI agent to write it

You do not have to write the provider yourself. Give an agent the data and this guide.

### 1. Gather the data

Put these in `.for_agents/<source>/` (untracked, so nothing there is committed):

- **A statement** (`.pdf`), and its password (a PAN, a date of birth…); or **API documentation** for the endpoint that lists holdings, with **one saved response body** (`.json`) from your own account.
- **What the credential is**: a PAN, an API key, a key and a secret, and what you do to get it.
- **What expires**: does the key or token stop working? When? Does the person have to sign in on the broker's site (and what do they see afterwards)?
- **What the source covers**: one broker account, or everything under a PAN at every broker?
- **A known total** from the source (the statement's grand total, the broker's own portfolio value on the same day), to check the parser by eye.

### 2. Paste this prompt

Replace the `<…>` parts:

````text
Write a new holdings source for the Wridhy app.

Read first, and follow exactly: docs/customization/holdings.md
Use as the pattern: packages/holdings/examples/example-statement.provider.ts (PDF in the mailbox),
packages/holdings/examples/example-broker.provider.ts (API with a key that does not expire), or
packages/holdings/src/providers/zerodha-stocks.provider.ts (API with a daily sign-in), and
packages/holdings/src/providers/cas-mutual-funds.provider.ts.

Source: <name, e.g. Groww Stocks>
Asset class: <stock | mutual_fund>
Coverage: <"account" (one broker's own account) or "all" (everything under the PAN, at every broker)>
Reads from: <"mailbox": sender address and the start of the subject, and what locks the PDF
             or "api": the endpoint(s), how it authenticates, and what each credential is called>
Sign-in: <none, or: what the person does on the broker's site each day and what they copy back>
Sample data is in .for_agents/<source>/ (real, so keep it out of anything you commit):
  <list the files and what each shows>
The known total on the day of the sample is <amount>.

Do this:
1. For a PDF, run `pnpm --filter @wridhy/holdings text <pdf> <password>` and read the lines your parser will get.
   Write packages/holdings/src/providers/<name>.provider.ts with a PURE parse function (text or JSON in,
   HoldingsStatement out) and a `sync` that uses ctx.fetch or ctx.mail.
2. Fill every declaration (howItWorks, needs, consentText, credentialsNoun, backfillLabel, setup (a guide screen, then the fields),
   backfillMaxDays…) in plain words. Do not edit any screen.
3. List it in src/registry.ts. That is the only other file you change.
4. Check the result against the known total, and make sure the holdings add up to it.
5. Add packages/holdings/test/<name>.test.ts: the parser on ANONYMISED copies of the layout (made-up names,
   ISINs, folios and ids), `sync` with a fake fetch or fake mail covering success, a refused credential,
   an outage, and (if there is a sign-in) a login result and an expired session. Never call the real API.
6. Run `pnpm --filter @wridhy/holdings test` and `pnpm type-check`. Both must pass.

Rules: always set `isin` and drop a row that has none. Set `account` for a broker, and `schemeCode` to the trading
symbol for stocks. Never throw on a response you do not understand: return a `problems` line. Mark credentials
refused only on an explicit refusal (or when every statement was refused), never on a timeout or a 500. Never put
a credential, token, URL or header in a problem, error or log. Never invent history for backfill: return what the
source really has and say so in `backfillLabel`. Throw HoldingsParseError rather than write a partial statement.
Never commit or quote real statements, PANs, keys, names or account ids. If a sample does not contain something
you need (for example how a pledged share appears), say so and ask me instead of guessing.

When done, tell me: what the source reads, what it skips, what the person has to do, and what I should check by eye.
````

### 3. Check the result

- Compare the parsed total with the source's own, and a few rows by eye.
- Open `git diff`: only `packages/holdings` (and `docs/`) should have changed, and no real names, PANs, keys or ids should be in tests.
- Turn the source on in Settings → Connectors → Investments, add your credentials in your Profile, sync, and open the Net Worth table. Run it twice: the second must change nothing.
