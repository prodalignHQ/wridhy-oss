/**
 * A complete, working provider, used as the worked example in
 * docs/customization/enrichers.md. It is NOT registered, so it never appears
 * in the app. To use it as a starting point, copy it to src/providers/, rename it,
 * and register it (see the guide).
 *
 * It reads a fuel receipt that looks like examples/fixtures/example-fuel-receipt.eml:
 *
 *   Example Fuel Co / Receipt / Station: MG Road, Bengaluru /
 *   Receipt No: / EF-20261105-00421 / Vehicle: / KA01AB1234 /
 *   Petrol (Premium) / 18.42 L @ ₹104.50 / ₹1,924.89 / GST / ₹0.11 /
 *   Total paid / ₹1,925.00 / Paid via UPI
 *
 * Every table cell is one line once the HTML is flattened by `htmlToLines`, so a
 * label and its value are neighbouring lines.
 */
import { htmlToLines, parseMoney } from '../src/html.js'
import type { EmailEnrichmentProvider, OrderCharge, ParsedOrder, RawEmail } from '../src/types.js'

/** Value of the line after the one that matches `label`, e.g. "Vehicle:" -> "KA01AB1234". */
function after(lines: string[], label: RegExp): string | undefined {
  const i = lines.findIndex((l) => label.test(l))
  return i >= 0 ? lines[i + 1] : undefined
}

export const exampleFuelProvider: EmailEnrichmentProvider = {
  // Stored on every order and in the household's opt-in list. Never change it once released.
  id: 'examplefuel',
  displayName: 'Example Fuel Co',
  // Must exist in src/categories.ts. Add a "vehicles" entry there to use this.
  category: 'vehicles',

  // Where the records come from. Gmail only searches these senders, so keep them tight
  // (a domain or a full address). `searchHint` is optional and keeps marketing mail out.
  source: { type: 'gmail', senders: ['examplefuel.test'], searchHint: 'subject:(receipt)' },

  // Which bank rows are payments to this vendor? Be specific: a false match attaches the wrong order.
  matchesTransaction(text) {
    return /example\s*fuel/i.test(text)
  },

  // Optional: fuel is paid at the pump, so the bank row is never later than a day
  matchOptions: { daysAfter: 1 },

  async parse(email: RawEmail): Promise<ParsedOrder | null> {
    // Return null for anything that is not a receipt. Never throw on an unfamiliar email.
    if (!email.html) return null
    const lines = htmlToLines(email.html)

    const receiptNo = after(lines, /^receipt no:?$/i)
    const total = parseMoney((after(lines, /^total paid$/i) ?? '').trim())
    if (!receiptNo || total === null) return null

    // Item line: "Petrol (Premium)" / "18.42 L @ ₹104.50" / "₹1,924.89"
    const fuelIdx = lines.findIndex((l) => /^(petrol|diesel)\b/i.test(l))
    if (fuelIdx < 0) return null
    const fuelName = lines[fuelIdx]!
    const quantity = lines[fuelIdx + 1]?.match(/^([\d.]+)\s*L\s*@\s*(.+)$/i)
    const fuelAmount = parseMoney(lines[fuelIdx + 2] ?? '')

    const charges: OrderCharge[] = []
    const gst = parseMoney(after(lines, /^gst$/i) ?? '')
    if (gst !== null) charges.push({ label: 'GST', amount: gst, kind: 'tax' })

    const method = lines.find((l) => /^paid via\b/i.test(l))?.replace(/^paid via\s*/i, '')

    return {
      provider: 'examplefuel',
      category: 'vehicles',
      externalOrderId: receiptNo,
      vendorName: 'Example Fuel Co',
      vendorAddress: lines.find((l) => /^station:/i.test(l))?.replace(/^station:\s*/i, '') ?? null,
      orderedAt: email.receivedAt,
      items: [{ name: fuelName, quantity: 1, amount: fuelAmount }],
      charges,
      totalPaid: total,
      payments: method ? [{ method, amount: total }] : [],
      // Facts that are neither items nor charges become label/value rows in the popover
      details: [
        { label: 'Vehicle', value: after(lines, /^vehicle:?$/i) ?? '' },
        ...(quantity ? [{ label: 'Quantity', value: `${quantity[1]} L` }, { label: 'Rate', value: `${quantity[2]} / L` }] : []),
      ].filter((d) => d.value),
      currency: 'INR',
      sourceMessageId: email.id,
    }
  },
}
