# Writing a bank statement parser

A **parser** teaches the app to read one bank's statement file and turn it into transactions. ICICI and HDFC ship today, for savings accounts and credit cards.

This guide is for developers, and for AI agents working on their behalf. It covers:

1. [How it fits together](#how-it-fits-together)
2. [Add a bank](#add-a-bank) (the short path)
3. [The parser contract](#the-parser-contract)
4. [One bank, several formats](#one-bank-several-formats)
5. [Writing `parse()`](#writing-parse)
6. [Pattern: CSV](#pattern-csv)
7. [Pattern: Excel (XLS / XLSX)](#pattern-excel-xls--xlsx)
8. [Pattern: PDF](#pattern-pdf)
9. [Show the bank in the UI](#show-the-bank-in-the-ui)
10. [Try it, test it](#try-it-test-it)
11. [Pitfalls](#pitfalls)
12. [Ask an AI agent to write it](#ask-an-ai-agent-to-write-it)

## How it fits together

```
 upload (file + bankId) ──▶ getParser(bankId)
                                  │  parser.parse(buffer, { password })
                                  ▼
                        ParsedTransaction[]   (date, description, amount > 0, debit | credit)
                                  │  rules-engine categorize()  +  dedupHash
                                  ▼
                       one DB transaction ──▶ transactions table
```

The user picks a bank when adding an account (Accounts → Add account). The account stores a `bankId`, and every statement uploaded to it is parsed by the parser registered under that id. Categorisation, de-duplication and storage are not the parser's business: it only turns bytes into rows.

| Where | What |
| --- | --- |
| `packages/parsers/src/base.parser.ts` | `BankParser`, `ParsedTransaction`, `ParseOptions`, `StatementPasswordError`: the contract |
| `packages/parsers/src/banks/` | One file per bank and format, plus one composite per bank |
| `packages/parsers/src/parser-registry.ts` | The list of parsers. Add a line here |
| `packages/parsers/src/index.ts` | Public exports. Add a line here |
| `packages/parsers/src/logger.ts` | `createParserLogger`: debug output, off by default (`PARSER_DEBUG=1`) |
| `apps/web/components/accounts/AddAccountDialog.tsx` | The bank picker (`BANK_OPTIONS`) |
| `apps/api/src/routes/statements.ts` | Calls `getParser(bankId)` for preview and upload |

## Add a bank

1. **Save real statements.** Put one of each format the bank offers (CSV, XLS, PDF…) into `.for_agents/bank/` for savings or `.for_agents/credit-card/` for cards. That folder is git-ignored on purpose: statements hold names, account numbers and balances. **Never commit them.**
2. **Create one parser per format**, e.g. `src/banks/axis-savings-csv.parser.ts`, `axis-savings-pdf.parser.ts`.
3. **Add a composite** `src/banks/axis-savings.parser.ts` that tries each format. Copy `icici-savings.parser.ts` ([why](#one-bank-several-formats)). A bank with a single format can skip this and register the one parser.
4. **Register it** in `src/parser-registry.ts`:

   ```ts
   import { axisSavingsParser } from './banks/axis-savings.parser.js'
   const parsers: BankParser[] = [
     iciciSavingsParser, iciciCreditParser, hdfcSavingsParser, hdfcCreditParser,
     axisSavingsParser,
   ]
   ```

5. **Export it** from `src/index.ts`: `export { axisSavingsParser } from './banks/axis-savings.parser.js'`.
6. **Show the bank in the UI** ([next section](#show-the-bank-in-the-ui)).
7. **Run it on your saved statements** until the output is right ([Try it](#try-it-test-it)), then `pnpm type-check`.

## The parser contract

```ts
export interface BankParser {
  readonly bankId: string        // stored on accounts. Never change it after release
  readonly displayName: string   // shown in the bank selector
  parse(buffer: ArrayBuffer, options?: ParseOptions): ParsedTransaction[] | Promise<ParsedTransaction[]>
}

export interface ParsedTransaction {
  date: Date
  description: string   // the bank's narration, as printed
  amount: number        // ALWAYS positive
  type: 'debit' | 'credit'
  balance?: number      // running balance after this row, if the statement has one
  referenceNo?: string  // cheque no., UTR, Sr. No.
}

export interface ParseOptions { password?: string }   // for password-protected PDFs
```

| Field | Notes |
| --- | --- |
| `bankId` | Lower-case with underscores. The web app builds it as `<bank>_savings` or `<bank>_credit` from the bank picker, so the **composite** parser must use exactly that. Per-format parsers use a suffix (`axis_savings_csv`). It is saved on every account, so renaming it orphans data. |
| `displayName` | Human label, e.g. "Axis Bank Savings Account". |
| `amount` | Always `Math.abs(...)`. `type` says which way the money moved. The API turns it into a signed value on insert. |
| `type` | Savings: `debit` is a withdrawal, `credit` a deposit. Cards: a purchase is a `debit`, a payment or refund is a `credit`. |
| `date` | Build it from the printed day, month and year (see [Pitfalls](#pitfalls)), not from `new Date('03/04/2026')`. |
| `description` | Keep the narration intact: the rules engine and the enrichers match on it. Join narrations that wrap onto a second line. |
| `parse()` | Return `[]` for a file that is not this format. Skip rows you cannot read. Do not throw on bad rows, but do rethrow a `StatementPasswordError` (see [PDF](#pattern-pdf)). |

## One bank, several formats

A bank rarely has one statement layout. ICICI savings alone comes as a **PDF**, a **CSV** download and a legacy **XLS**, and the card statement has its own PDF and CSV. Each has different columns, date formats and quirks, and the user does not tell the app which one they uploaded, only the bank.

So a bank is built from small parts:

```
icici-savings.parser.ts          composite: bankId 'icici_savings', tries each strategy in order
 ├─ icici-savings-pdf.parser.ts    bankId 'icici_savings_pdf'
 ├─ icici-savings-csv.parser.ts    bankId 'icici_savings_csv'
 └─ icici-savings-xls.parser.ts    bankId 'icici_savings_xls'
```

The composite is short. It runs each format parser on a **copy** of the buffer (PDF parsing can detach it), returns the first result with rows, moves on when one returns `[]` or throws, and rethrows `StatementPasswordError` so the user is asked for the password. Read [`icici-savings.parser.ts`](../../packages/parsers/src/banks/icici-savings.parser.ts) and copy it.

Rules of thumb:

- **Cover every format you have a sample for.** If the bank offers PDF, CSV and XLS, write all three. A missing format means a user's upload fails with "0 transactions".
- **Each format parser must say "not mine" cleanly** by returning `[]` when the header it expects is absent. That is what lets the composite fall through to the next one.
- **Order the strategies** so the cheap, strict ones go first or the one that is least likely to false-match goes first. Put PDF first only if the PDF parser rejects non-PDFs quickly.
- **A bank can change a layout over time.** If a sample from last year differs from this year's, the format parser handles both (look for the header row, not a fixed row number), or becomes two parsers.
- **Savings and cards are different parsers** (`axis_savings`, `axis_credit`), even for the same bank.

## Writing `parse()`

Statements start with a preamble (account holder, period, address) and end with a footer (totals, disclaimers). The transaction table sits in between.

**Find the header row first, then read below it.** Scan for the row that has the column names (`Date`, `Particulars`, `Withdrawals`…), record each column's index by name, and read rows after it. A fixed row number breaks when the bank adds a banner line.

**Skip what is not a transaction** instead of failing: blank rows, repeated headers on each PDF page, "Opening balance" and "Closing balance" rows, page totals.

**Debit and credit columns.** Many banks print two columns, one empty per row. Others print one signed column or a `Dr`/`Cr` flag. Handle the one in your sample.

**Money.** Strip `₹`, `Rs.`, commas and spaces before `parseFloat`. Watch for `(1,234.00)` and `1,234.00 Dr` styles. Check that `isNaN` is handled.

**Multi-line narrations.** If a row has no date but has text in the description column, it continues the previous row: append it to `last.description`.

**Check your work with the balance.** When the statement has a running balance, each row's balance should equal the previous balance minus the debit or plus the credit. That one check catches swapped debit/credit columns, a wrong sign and a skipped row. The ICICI parsers do it.

Use the logger rather than `console.log`:

```ts
import { createParserLogger } from '../logger.js'
const log = createParserLogger('axis_savings_csv')
log.debug(`Parsed ${rows.length} rows`)
```

Run with `PARSER_DEBUG=1` to see it.

## Pattern: CSV

[`icici-savings-csv.parser.ts`](../../packages/parsers/src/banks/icici-savings-csv.parser.ts) is the reference. The shape:

```ts
import Papa from 'papaparse'
import type { BankParser, ParsedTransaction } from '../base.parser.js'

export const axisSavingsCsvParser: BankParser = {
  bankId: 'axis_savings_csv',
  displayName: 'Axis Bank Savings Account (CSV)',

  parse(buffer: ArrayBuffer): ParsedTransaction[] {
    const text = new TextDecoder().decode(buffer)
    const { data } = Papa.parse<string[]>(text, { header: false, skipEmptyLines: true })

    const out: ParsedTransaction[] = []
    let col: Record<'date' | 'desc' | 'debit' | 'credit' | 'balance', number> | null = null

    for (const row of data) {
      if (!col) {                                   // 1. find the header row
        const names = row.map((c) => c.trim().toLowerCase())
        if (names.includes('date') && names.includes('particulars')) {
          col = {
            date: names.indexOf('date'), desc: names.indexOf('particulars'),
            debit: names.indexOf('withdrawals'), credit: names.indexOf('deposits'),
            balance: names.indexOf('balance'),
          }
        }
        continue
      }
      const debit = money(row[col.debit]), credit = money(row[col.credit])
      const date = parseDmy(row[col.date])          // 2. read rows below it
      if (!date || (!debit && !credit)) continue    // 3. skip what is not a transaction
      out.push({
        date,
        description: (row[col.desc] ?? '').trim(),
        amount: debit || credit,
        type: debit ? 'debit' : 'credit',
        balance: money(row[col.balance]) || undefined,
      })
    }
    return out
  },
}
```

(`money` and `parseDmy` are small helpers you write once per file: strip `₹` and commas then `parseFloat`; split `DD-MM-YYYY` into `new Date(y, m - 1, d)`.)

CSVs from some banks are not UTF-8, or have a BOM. `TextDecoder` handles the BOM. If you see `�`, try `new TextDecoder('windows-1252')`.

## Pattern: Excel (XLS / XLSX)

Many banks issue `.xls` that is really an HTML table, or a true workbook. `xlsx` (SheetJS) reads both. See [`icici-savings-xls.parser.ts`](../../packages/parsers/src/banks/icici-savings-xls.parser.ts).

```ts
import * as XLSX from 'xlsx'

const wb = XLSX.read(new Uint8Array(buffer), { type: 'array' })
const sheet = wb.Sheets[wb.SheetNames[0]!]
if (!sheet) return []
const rows = XLSX.utils.sheet_to_json<string[]>(sheet, {
  header: 1, blankrows: false,
  raw: false,        // formatted text, so dates arrive as printed
})
```

Then find the header row and read below it, exactly as for CSV. With `raw: false` the date comes as the cell's displayed text, in whatever locale format the file was saved with, so parse it explicitly. If you use `raw: true`, dates are serial numbers: convert with `XLSX.SSF.parse_date_code(n)`, which returns `{ y, m, d }`.

## Pattern: PDF

PDF statements are text laid out in columns, not tables. The parsers use `pdf-parse` to get the text, then regular expressions per line. Read [`icici-savings-pdf.parser.ts`](../../packages/parsers/src/banks/icici-savings-pdf.parser.ts) and `icici-credit-pdf.parser.ts`.

- **Password-protected PDFs.** Banks usually protect statements with a password built from the customer's details. `parse` receives it as `options.password`. When pdf-parse reports a missing or wrong password, call `throwIfPasswordError(err)` from `base.parser.ts` in your `catch`: it raises a typed `StatementPasswordError` that the API turns into a "password required / incorrect" prompt. Do not swallow it.
- **Dump the text first.** Before writing a regex, print what `pdf-parse` returns for your sample (with `log.debug`) and write against that, not against what the PDF looks like on screen. Column order and spacing in the text often differ.
- **Match a whole row** with one anchored regex (date, narration, amounts) and treat lines that do not match as continuations or noise.
- **Pages repeat the header and the page total.** Skip both.
- **Do not guess from a scan.** An image-only PDF has no text layer. Return `[]` rather than inventing rows.

## Show the bank in the UI

The bank picker is a list in [`AddAccountDialog.tsx`](../../apps/web/components/accounts/AddAccountDialog.tsx). Add an entry to `BANK_OPTIONS` and extend the `BankKey` type:

```ts
type BankKey = 'hdfc' | 'icici' | 'axis'

{
  key: 'axis',                       // bankId becomes `axis_savings` / `axis_credit`
  name: 'Axis Bank',
  short: 'Axis',
  tagline: 'Savings statements supported',   // say what you actually built
  badgeBg: 'bg-[#97144D]', badgeText: 'text-white',
  cardGradient: 'from-[#3a0a1f] via-[#97144D] to-[#5c0c30]',
  cardAccent: 'bg-[#E5A823]',
},
```

The dialog builds `bankId` as `${key}_savings` for a bank account and `${key}_credit` for a credit card, so your composite parsers must carry those ids. If you only built one of the two, say so in `tagline` so users are not offered a card that fails.

## Try it, test it

The parsers package has no test runner or CLI yet. To try a parser on a saved statement, use a throwaway script run with `tsx` (available in `apps/api`, which can import `@wridhy/parsers`). Save it as `apps/api/_try.mts`, run it, and **delete it afterwards** (do not commit it):

```ts
// apps/api/_try.mts
import { readFileSync } from 'node:fs'
import { getParser } from '@wridhy/parsers'

const [bankId, file] = process.argv.slice(2)
const buf = readFileSync(file!)
const rows = await getParser(bankId!)!.parse(
  buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
  { password: process.env.PW },
)
console.table(rows.slice(0, 15))
console.log(rows.length, 'rows')
```

```bash
cd apps/api && PARSER_DEBUG=1 pnpm exec tsx _try.mts axis_savings ../../.for_agents/bank/axis-savings.csv
```

Do this for **every sample, of every format**. Check against the statement by eye that:

- the row count equals the number of transactions printed (no skipped, no duplicated rows);
- debits and credits are the right way round, and amounts are positive;
- dates are right, especially day versus month (a date like `03/04/2026`) and the year on a statement that spans December to January;
- narrations are complete, including ones that wrap onto two lines;
- with a running balance, each row's balance follows from the one before;
- a file of another format, or another bank, returns `[]` and does not throw (except for the password error).

Then run `pnpm type-check`. Finally upload a statement in the app (Statements → Upload) and compare the preview with the file.

If you add automated tests, build the input from an **anonymised copy** of the layout: keep the structure and headers, replace names, account numbers, narrations and amounts with made-up ones.

## Pitfalls

- **Privacy.** Real statements hold names, account and card numbers, addresses and balances. Keep them in `.for_agents/` (git-ignored). Anything committed (tests, fixtures, docs, comments) must be made up.
- **Timezones.** `new Date('2026-03-04')` is UTC midnight and shifts a day in some timezones. Build dates with `new Date(year, month - 1, day)` from parts you parsed yourself, and be explicit about `DD/MM` versus `MM/DD`.
- **Amounts are positive numbers** in rupees, not strings, not paise. Sign lives in `type`.
- **`bankId` is forever.** It is stored on every account.
- **Do not throw on a bad row or an unfamiliar file.** Skip the row, or return `[]`.
- **Every format needs a sample.** Do not write a parser for a layout you have not seen. Ask for the file.
- **Layouts drift.** Locate columns by header name and rows by pattern, not by index.
- **Duplicates are handled for you.** The API hashes `account | date | amount | description` and skips repeats, so re-uploading overlapping statements is safe. That also means two genuinely identical rows on one day must keep identical descriptions: do not "fix" them apart.
- **Passwords.** Never log the password, and never store it in a file you commit.

## Ask an AI agent to write it

You do not have to write the parser yourself. Give an agent the data and this guide.

### 1. Gather the data

Put these in `.for_agents/` (it is git-ignored, so nothing there is committed). **A bank usually has more than one format, and each needs its own sample**:

- `.for_agents/bank/` for savings or current accounts, `.for_agents/credit-card/` for card statements.
- **One file per format**, named so the format is obvious: `axis-savings.pdf`, `axis-savings.csv`, `axis-savings.xls`. If the bank has changed its layout, include an old and a new one.
- **A statement with the unusual cases**: a refund or reversal, a narration that wraps onto two lines, a statement that crosses a year end, a page break in the middle of the table.
- **The PDF password** if there is one, as a hint only (for example "first 4 letters of name + date of birth"). Do not write the real password in a file or in the prompt.
- **The facts you can check against**: the number of transactions, and the opening and closing balance, for each sample.

### 2. Paste this prompt

Replace the `<…>` parts:

````text
Write a new bank statement parser for the Wridhy app.

Read first, and follow exactly: docs/customization/parsers.md
Use as the pattern: the ICICI savings parsers in packages/parsers/src/banks/
(icici-savings.parser.ts is the composite; the -csv, -pdf and -xls files are the formats).

Bank: <name, e.g. Axis Bank>
Account type: <savings | credit card>
bankId for the composite parser: <e.g. axis_savings, or axis_credit>
The samples are in .for_agents/<bank | credit-card>/ (real statements, so keep them out of anything you commit):
  <one line per file: name, format and what it shows, e.g.
   "axis-savings.csv: CSV download, Jan-Mar 2026, 42 transactions, opening 10,000.00, closing 8,512.40",
   "axis-savings.pdf: monthly PDF e-statement, password-protected, contains a refund",
   "axis-savings-old.xls: the pre-2025 layout">
Formats I have NOT given you samples for: <e.g. XLSX>. Do not guess those. Tell me what is missing.

Do this:
1. Read every sample. For each one, dump the text or rows (PDF text from pdf-parse, CSV rows, XLS rows)
   and write down its layout: header names, date format, debit/credit columns, preamble, footer.
2. Write one parser per format in packages/parsers/src/banks/<bank>-<type>-<format>.parser.ts,
   each with its own bankId (<composite id>_<format>). Find the header row and the columns by name,
   not by position. Return [] for a file that is not that format.
3. Write the composite packages/parsers/src/banks/<bank>-<type>.parser.ts with the composite bankId,
   trying every format in turn like icici-savings.parser.ts does, and rethrowing StatementPasswordError.
4. Register the composite in src/parser-registry.ts and export all of them from src/index.ts.
   Add the bank to BANK_OPTIONS and BankKey in apps/web/components/accounts/AddAccountDialog.tsx
   if it is not already there.
5. Run each parser on its sample with a throwaway script (see "Try it, test it" in the guide; delete it afterwards). For every sample the row count,
   the debit and credit totals and the running balance must match what I gave you. Fix until they do.
   A file of another format must return [] without throwing.
6. Run `pnpm type-check`. It must pass.

Rules: amount is always positive and `type` carries the direction. Build dates from parts, never from
new Date(string). Never throw on a bad row or an unfamiliar file; skip or return []. Never commit,
quote or paste real narrations, names, account numbers or balances into code, comments or tests; any
fixture must be made up. If a sample is missing something you need (a refund, a year end, a wrapped
narration), say so and ask me instead of guessing.

When done, tell me: which formats are covered, which are not and why, and what I should check by eye.
````

### 3. Check the result

- Run each parser on your own statements and compare with the file by eye: count, a refund, a wrapped narration, the first and last row.
- Open `git diff` and make sure only `packages/parsers`, `AddAccountDialog.tsx` and docs changed, and that no real narration, name or account number ended up in code or comments.
- Add the account in the app, upload each format (Statements → Upload) and check the preview before importing.
