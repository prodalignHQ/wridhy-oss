# Writing an enricher

An **enricher** teaches the app to add detail to a bank transaction by reading the email the vendor sent for it. Swiggy and Zomato are the two that ship: a transaction paid to them gains the restaurant, the items and the bill.

This guide is for developers, and for AI agents working on their behalf. It covers:

1. [How it fits together](#how-it-fits-together)
2. [Add a vendor to an existing category](#add-a-vendor-to-an-existing-category) (the 10-minute path)
3. [Add a new category](#add-a-new-category) (shopping, vehicles, groceries…)
4. [The provider contract](#the-provider-contract)
5. [Writing `parse()`](#writing-parse)
6. [Matching an order to a transaction](#matching-an-order-to-a-transaction)
7. [Worked example](#worked-example-a-fuel-receipt)
8. [Try it, test it](#try-it-test-it)
9. [Pitfalls](#pitfalls)
10. [Ask an AI agent to write it](#ask-an-ai-agent-to-write-it)

## How it fits together

```
 Gmail ──(search the vendor's senders)──▶ emails
                                            │  provider.parse(email)
                                            ▼
                                      ParsedOrder   (restaurant, items, charges, total, extra details)
                                            │  matchOrders(...)  vendor name + amount + date
                                            ▼
                         transaction_enrichments row ◀──▶ a bank transaction
                                            │
                                            ▼
                              the (i) popover on transactions and invoices
```

A household opts in per vendor (Settings → Connectors). Only opted-in vendors' senders are searched. The same code runs from the "Order details" dialog (a date range) and automatically after a statement import.

Everything a vendor needs lives in **one provider file** in `packages/enrichers`. Nothing else knows vendors by name: the API, the database and the web app all work from what the providers declare. Adding a vendor or a category touches only that package.

| Where | What |
| --- | --- |
| `packages/enrichers/src/types.ts` | `EnrichmentProvider`, `ParsedOrder`, `EnrichmentCategoryDef`: the contract |
| `packages/enrichers/src/providers/` | One file per vendor |
| `packages/enrichers/src/registry.ts` | The list of providers. Add a line here |
| `packages/enrichers/src/categories.ts` | The list of categories (menus). Add an entry here |
| `packages/enrichers/src/html.ts`, `pdf.ts` | Helpers: `htmlToLines`, `parseMoney`, `pdfToText` |
| `packages/enrichers/src/matcher.ts` | Pairs orders with transactions |
| `packages/enrichers/examples/` | A complete, unregistered example and its sample email |
| `packages/enrichers/scripts/try.ts` | Runs a provider on a saved `.eml` |

## Add a vendor to an existing category

1. **Save real emails.** Export two or three order emails as `.eml` (Gmail: ⋮ → *Download message*) into `.for_agents/<vendor>/`. That folder is untracked on purpose: real emails hold names, addresses and order data. **Never commit them.**
2. **Create `src/providers/<vendor>.provider.ts`.** Copy `examples/fuel-station.provider.ts` and change the details.
3. **Register it** in `src/registry.ts`:

   ```ts
   import { myVendorProvider } from './providers/myvendor.provider.js'
   const providers: EnrichmentProvider[] = [swiggyProvider, zomatoProvider, myVendorProvider]
   ```

4. **Run it on your saved emails** until the output is right ([Try it](#try-it-test-it)).
5. **Add a test** with an anonymised copy of the email layout ([Test it](#try-it-test-it)).
6. `pnpm type-check` and `pnpm --filter @wridhy/enrichers test`.

That is all. The vendor now appears under its category's menu in Settings → Connectors with an opt-in switch, is searched in Gmail when switched on, and shows in the (i) popover.

## Add a new category

A category is a menu under Settings → Connectors ("Food Delivery Orders"). To add one, **add an entry in `src/categories.ts`**:

```ts
export const ENRICHMENT_CATEGORIES: readonly EnrichmentCategoryDef[] = [
  { id: 'food', label: 'Food Delivery Orders', description: '…', icon: 'utensils-crossed' },
  {
    id: 'vehicles',
    label: 'Vehicle Expenses',
    description: 'Add litres, rate and vehicle to fuel and service payments. Receipts are read from your connected email.',
    icon: 'car', // any lucide icon name, kebab-case: https://lucide.dev/icons
  },
]
```

Then set `category: 'vehicles'` on a provider. The menu, its icon and its switches appear on their own: the API sends the category list and the web app draws it, so **there is no web change**. A category with no provider is not shown.

The registry checks this when the API starts. A provider whose `category` is not in `categories.ts`, or two providers with the same `id`, stop start-up with a message naming the fix.

If a category's data does not fit `items` and `charges` (a fuel receipt has litres and a vehicle number), put it in `details`: label/value rows shown in the popover. See the [example](#worked-example-a-fuel-receipt).

## The provider contract

```ts
export interface EnrichmentProvider {
  readonly id: string                 // stored in the database. Never change it after release
  readonly displayName: string        // "Swiggy": shown on the switch and in the popover
  readonly category: string           // an id from categories.ts
  readonly senders: readonly string[] // domains or addresses searched in Gmail
  readonly searchHint?: string        // extra Gmail terms, e.g. 'subject:(order)'
  readonly matchOptions?: MatchOptions
  matchesTransaction(text: string): boolean
  parse(email: RawEmail): Promise<ParsedOrder | null>
}
```

| Field | Notes |
| --- | --- |
| `id` | Lower-case, no spaces. It is saved on every order and in each household's opt-in list, so renaming it orphans data. |
| `senders` | The only mail the app reads for this vendor. Use the narrowest you can: `noreply@vendor.com`, or `vendor.com` if several addresses send orders. Matching is a substring test on the `From` header. |
| `searchHint` | Keeps marketing out of the search. It is only applied when every selected provider shares the same hint, so make it a safe, common one (`subject:(order)`). `parse()` must still reject non-orders, because the hint is only a filter. |
| `matchesTransaction(text)` | Receives the bank narration and merchant. True when it looks like a payment to this vendor, e.g. `/swiggy\|bundl\s*tech/i`. Look at real narrations: UPI shows the payee handle, cards show the legal entity (Zomato is "Eternal Limited"). Too broad attaches the wrong order. |
| `matchOptions` | Optional. See [Matching](#matching-an-order-to-a-transaction). |
| `parse(email)` | Returns a `ParsedOrder`, or `null` if this email is not an order. Never throw on an email you do not recognise. |

`RawEmail` is what you get: `id`, `from`, `subject`, `receivedAt`, `html`, `text`, and `attachments` (each with `filename`, `mimeType` and `getData()`; the bytes are only downloaded when you call it).

`ParsedOrder` is what you return:

| Field | Notes |
| --- | --- |
| `provider`, `category` | Your `id` and `category` |
| `externalOrderId` | The vendor's order or receipt number. It makes re-runs safe: an order is stored once per `(provider, externalOrderId)`. Required |
| `vendorName`, `vendorAddress` | Where it was bought: restaurant, store, station |
| `orderedAt` | Usually `email.receivedAt` |
| `items` | `{ name, quantity, amount }` where `amount` is the **line total**, or `null` if the email gives no price |
| `charges` | `{ label, amount, kind }`, kind `fee`, `tax`, `discount` or `other`. Discounts are **negative** |
| `totalPaid` | What the customer paid in all. The matcher compares it with the bank debit |
| `payments` | `{ method, amount }` per payment method, for a split bill (wallet + card). The matcher also tries each part. Use `[]` if unknown |
| `details` | Optional `{ label, value }` rows for anything that is not an item or charge |
| `sourceMessageId` | `email.id` |

## Writing `parse()`

Order emails are HTML tables. `htmlToLines(html)` flattens one to a list of trimmed, non-empty text lines. **Every table cell and block element ends a line**, so a "label | amount" row becomes two neighbouring lines:

```
Soft Shell Taco - Mexican Chicken x2
₹290
Cheesy Dip x2
₹98
```

That makes parsers short and robust to styling changes. Dump the lines for a real email first, then write against them:

```bash
pnpm --filter @wridhy/enrichers try swiggy ../../.for_agents/swiggy/order.eml --lines
```

Helpers (all exported from `@wridhy/enrichers`):

- `htmlToLines(html)`: described above. Decodes entities like `&#8377;` (₹).
- `parseMoney('₹1,234.50' | '- ₹149.99' | 'Rs. 20')` returns a number, or `null` if the text is not an amount.
- `pdfToText(bytes)` returns the text of a PDF, or `null`. Use it when the numbers are in an attachment.

**Locate by labels, not positions.** Find the line `BILL DETAILS`, the line after `Order ID:`. Templates add and drop banner lines, so a fixed index breaks while a label survives.

**Attachments.** Zomato's email body has no prices; the restaurant invoice PDF does:

```ts
const invoice = email.attachments.find((a) => /^order_invoice/i.test(a.filename))
const text = invoice ? await pdfToText(await invoice.getData()) : null
```

Treat the attachment as a bonus: if it is missing or unreadable, still return what the body gave you.

**Be strict about what is an order.** Return `null` unless you found the order id, a total and at least one item. A half-parsed order is worse than none, because it gets attached to a transaction.

**What a vendor sends that you do not model** (delivery fees on a separate invoice, a loyalty discount) can go in one `charges` entry for the remainder. Zomato does this: `totalPaid` minus the sum of its items becomes "Delivery, fees & other charges".

## Matching an order to a transaction

`matchOrders` pairs each order with at most one bank debit, best pair first, and each transaction takes at most one order. A transaction is a candidate when:

1. it is a **debit**, and `matchesTransaction(description + merchant)` is true;
2. its amount equals `totalPaid` (or any single `payments[].amount`) within `amountTolerance` (default ₹1);
3. its date is from `daysBefore` days before to `daysAfter` days after the order (defaults 1 and 4, since card payments post late).

A match is `high` confidence when the amount is exact, it is within a day and nothing else ties; otherwise it is `low` and the popover tells the user to check it. Orders that match nothing are saved unmatched and picked up by a later run.

Override the window per provider with `matchOptions`, e.g. fuel is paid at the pump so `matchOptions: { daysAfter: 1 }`, while a marketplace that charges on dispatch may need `{ daysAfter: 10 }`.

## Worked example: a fuel receipt

`packages/enrichers/examples/fuel-station.provider.ts` is a full provider for a made-up vendor in a **new category**, `vehicles`, with a sample email in `examples/fixtures/example-fuel-receipt.eml`. It is unregistered, so it never shows in the app. Run it:

```bash
pnpm --filter @wridhy/enrichers try examples/fuel-station.provider.ts examples/fixtures/example-fuel-receipt.eml
```

The email flattens to these lines:

```
Example Fuel Co
Receipt
Station: MG Road, Bengaluru
Receipt No:
EF-20261105-00421
Vehicle:
KA01AB1234
Petrol (Premium)
18.42 L @ ₹104.50
₹1,924.89
GST
₹0.11
Total paid
₹1,925.00
Paid via UPI
```

The core of the provider:

```ts
export const exampleFuelProvider: EnrichmentProvider = {
  id: 'examplefuel',
  displayName: 'Example Fuel Co',
  category: 'vehicles',                 // needs an entry in categories.ts
  senders: ['examplefuel.test'],
  searchHint: 'subject:(receipt)',
  matchesTransaction: (text) => /example\s*fuel/i.test(text),
  matchOptions: { daysAfter: 1 },       // paid at the pump

  async parse(email) {
    if (!email.html) return null
    const lines = htmlToLines(email.html)

    const receiptNo = after(lines, /^receipt no:?$/i)           // the line after the label
    const total = parseMoney(after(lines, /^total paid$/i) ?? '')
    if (!receiptNo || total === null) return null               // not a receipt

    const fuelIdx = lines.findIndex((l) => /^(petrol|diesel)\b/i.test(l))
    if (fuelIdx < 0) return null
    const qty = lines[fuelIdx + 1]?.match(/^([\d.]+)\s*L\s*@\s*(.+)$/i)

    return {
      provider: 'examplefuel', category: 'vehicles',
      externalOrderId: receiptNo,
      vendorName: 'Example Fuel Co',
      items: [{ name: lines[fuelIdx]!, quantity: 1, amount: parseMoney(lines[fuelIdx + 2] ?? '') }],
      charges: [{ label: 'GST', amount: 0.11, kind: 'tax' }],
      totalPaid: total,
      payments: [{ method: 'UPI', amount: total }],
      details: [                                                // neither item nor charge
        { label: 'Vehicle', value: 'KA01AB1234' },
        { label: 'Quantity', value: `${qty![1]} L` },
        { label: 'Rate', value: `${qty![2]} / L` },
      ],
      // …address, orderedAt, currency, sourceMessageId (see the file for the full version)
    }
  },
}
```

To turn it into a real provider: copy it to `src/providers/`, replace the sender, patterns and layout with your vendor's, add a `vehicles` entry to `categories.ts`, and register it in `registry.ts`.

## Try it, test it

**Try it** on saved emails, before registering anything:

```bash
# <provider> is a registered id, or a path to a provider file. Paths are relative to packages/enrichers
pnpm --filter @wridhy/enrichers try <provider> <file.eml> [more.eml …] [--lines]
```

It prints the email's sender, subject and attachments, the parsed order as JSON (or `null` if the provider skipped it), and warns if the sender is not in the provider's `senders`. `--lines` also prints the numbered text lines your parser sees. With no arguments it lists registered providers.

Check, against the real email, that:

- every item, quantity and price is right, and items plus charges add up to `totalPaid`;
- discounts are negative, "free" is `0`;
- an unrelated email from the same sender (a promo, a delivery update) returns `null`.

**Test it.** Add `test/<vendor>.test.ts` (run with `pnpm --filter @wridhy/enrichers test`). Build the email from an **anonymised copy** of the real layout: keep the structure and labels, replace names, addresses and order ids with made-up ones. `test/providers.test.ts` does this for Swiggy and Zomato, and `test/examples.test.ts` shows loading an `.eml` fixture with `parseEml` from `@wridhy/enrichers/dev`. Test at least: a normal order, a split or discounted bill if the vendor has them, and a non-order email returning `null`.

## Pitfalls

- **Privacy.** Real emails and PDFs hold names, addresses and payment details. Keep them in `.for_agents/` (untracked). Anything committed (fixtures, tests, docs) must be made up.
- **Do not throw** on unfamiliar emails. Return `null`.
- **Amounts are numbers** (rupees, not paise, not strings). Use `parseMoney`.
- **`id` is forever.** It is stored with every order and opt-in.
- **Narrow `senders` and `matchesTransaction`.** They decide whose mail is read and which transactions get an order attached.
- **Templates differ within one vendor.** Swiggy restaurant orders and Instamart are different layouts. Cover what you have samples for and return `null` for the rest, rather than guessing.
- **One email, one order.** If a vendor bundles several orders in one email, parse the first and note the limit in a comment, or open an issue about supporting several.
- **Scope today.** Orders come from email only, in INR. Supporting another source (SMS, an API) or currency means extending `RawEmail` and `ParsedOrder`, not a provider.
- **Behind the scenes** the app stores `items`, `charges` and `details` as JSON, so a provider can add detail without a database change.

## Ask an AI agent to write it

You do not have to write the provider yourself. Give an agent the data and this guide.

### 1. Gather the data

Put these in `.for_agents/<vendor>/` (it is untracked, so nothing there is committed):

- **Two or three order emails** as `.eml`, including different cases if you can: a discount, several items, a split payment, an order with a PDF. Gmail: open the email, ⋮ → *Download message*.
- **The PDF invoices**, if the vendor attaches them (they are inside the `.eml` too).
- **A bank narration** of a payment to the vendor, as it appears in your statement (e.g. `UPI-EXAMPLEFUEL-examplefuel@bank-1234`), and the amount and date of that payment next to the matching email.
- **The category**: an existing one (`food`), or the name, label and icon for a new one.

### 2. Paste this prompt

Replace the `<…>` parts:

````text
Write a new enrichment provider for the Wridhy app.

Read first, and follow exactly: devdocs/guides/02-enrichers/README.md
Use as the pattern: packages/enrichers/examples/fuel-station.provider.ts
and the Swiggy/Zomato providers in packages/enrichers/src/providers/.

Vendor: <name, e.g. Uber Eats>
Category: <existing id such as "food", or a NEW one: id, label, description, lucide icon name>
Sender(s) of the order emails: <e.g. noreply@ubereats.com>
Sample data is in .for_agents/<vendor>/ (real emails, so keep it out of anything you commit):
  <list the files and what each shows, e.g. "order-discount.eml has a coupon">
A bank narration for a payment to this vendor: "<narration>". It was <amount> on <date>,
for the email <file>.

Do this:
1. Run `pnpm --filter @wridhy/enrichers try <provider-path> <eml> --lines` on each sample to see the text lines, then write
   packages/enrichers/src/providers/<vendor>.provider.ts. Find values by their labels, not by position.
2. Register it in src/registry.ts. If the category is new, add it to src/categories.ts.
3. Run `try` on every sample until the order, items, prices, charges and total are exactly right
   and items plus charges add up to the total. An unrelated email from the same sender must return null.
4. Add packages/enrichers/test/<vendor>.test.ts built from ANONYMISED copies of the layout
   (made-up names, addresses and order ids). Do not copy anything real into it.
5. Run `pnpm --filter @wridhy/enrichers test` and `pnpm type-check`. Both must pass.

Rules: never throw on an unfamiliar email, return null. Amounts are numbers in rupees. Discounts are
negative. Do not edit anything outside packages/enrichers unless the guide says to. Never commit or
quote real emails, names, addresses or order ids. If a sample does not contain something you need
(for example how a split payment looks), say so and ask me instead of guessing.

When done, tell me: what the provider reads, what it skips, and what I should check by eye.
````

### 3. Check the result

- Run `try` on your own emails and compare against the email by eye.
- Open `git diff` for files in `packages/enrichers` only, and make sure no real names, addresses or order ids ended up in tests.
- Switch the vendor on in Settings → Connectors, run **Order details** on a range that includes a known order, and open its (i).
