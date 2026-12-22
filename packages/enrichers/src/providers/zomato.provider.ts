import { htmlToLines, parseMoney } from '../html.js'
import { pdfToText } from '../pdf.js'
import type { EmailEnrichmentProvider, OrderCharge, OrderItem, ParsedOrder, RawEmail } from '../types.js'

const ITEM_LINE = /^(\d+)\s*x\s+(.+)$/i

/**
 * The email body lists items without prices and gives only the total, so prices
 * come from the restaurant's `Order_Invoice*.pdf`, whose rows look like
 *   `1 x Masala Dosai \t185.71 \t0.00 \t185.71 \t2.50% \t4.64 \t2.50% \t4.64 \t195.00`
 * (the last column is the GST-inclusive line total).
 */
export function parseZomatoInvoiceItems(text: string): OrderItem[] {
  const items: OrderItem[] = []
  for (const row of text.split('\n')) {
    const cells = row.split('\t').map((c) => c.trim())
    if (cells.length < 3) continue
    const head = cells[0]!.match(ITEM_LINE)
    const total = parseMoney(cells[cells.length - 1]!)
    if (!head || total === null) continue
    items.push({ name: head[2]!.trim(), quantity: Number(head[1]), amount: total })
  }
  return items
}

/**
 * Layout of the body, as text lines:
 *   ... ORDER ID: <id> / Delivered / <restaurant> / <address> /
 *   <qty> X <item> ... / Total paid - ₹576.63
 */
export const zomatoProvider: EmailEnrichmentProvider = {
  id: 'zomato',
  displayName: 'Zomato',
  category: 'food',
  source: { type: 'gmail', senders: ['zomato.com'], searchHint: 'subject:(order)' },

  matchesTransaction(text) {
    return /zomato|eternal\s*(ltd|limited)/i.test(text)
  },

  async parse(email: RawEmail): Promise<ParsedOrder | null> {
    if (!email.html) return null
    const lines = htmlToLines(email.html)

    // The id is on the label's line or, in other templates, on the next one
    const idIdx = lines.findIndex((l) => /^order id:?(\s*\d{6,})?$/i.test(l))
    if (idIdx < 0) return null
    const externalOrderId =
      lines[idIdx]!.match(/\d{6,}/)?.[0] ?? lines[idIdx + 1]?.match(/^\d{6,}$/)?.[0]
    if (!externalOrderId) return null

    const totalLine = lines.find((l) => /^total paid\b/i.test(l))
    const totalPaid = totalLine ? parseMoney(totalLine.replace(/^total paid\s*[-:–]?\s*/i, '')) : null
    if (totalPaid === null) return null

    const firstItem = lines.findIndex((l, i) => i > idIdx && ITEM_LINE.test(l))
    if (firstItem < 0) return null

    // "<restaurant>" and "<address>" are the two lines above the first item
    const vendorName = lines[firstItem - 2]
    const vendorAddress = lines[firstItem - 1] ?? null
    if (!vendorName || /^delivered$/i.test(vendorName)) return null

    let items: OrderItem[] = []
    for (let i = firstItem; i < lines.length; i++) {
      const m = lines[i]!.match(ITEM_LINE)
      if (!m) break
      items.push({ name: m[2]!.trim(), quantity: Number(m[1]), amount: null })
    }

    const charges: OrderCharge[] = []
    const invoice = email.attachments.find((a) => /^order_invoice/i.test(a.filename))
    if (invoice) {
      const text = await pdfToText(await invoice.getData())
      const priced = text ? parseZomatoInvoiceItems(text) : []
      if (priced.length > 0) {
        items = priced
        // Delivery, platform fees, discounts etc. are billed on separate invoices
        // that are not itemised in the email, so keep them as a single remainder
        const itemsTotal = priced.reduce((sum, it) => sum + (it.amount ?? 0), 0)
        const remainder = Math.round((totalPaid - itemsTotal) * 100) / 100
        if (Math.abs(remainder) >= 0.01) {
          charges.push({
            label: remainder > 0 ? 'Delivery, fees & other charges' : 'Discounts & adjustments',
            amount: remainder,
            kind: remainder > 0 ? 'other' : 'discount',
          })
        }
      }
    }

    return {
      provider: 'zomato',
      category: 'food',
      externalOrderId,
      vendorName,
      vendorAddress,
      orderedAt: email.receivedAt,
      items,
      charges,
      totalPaid,
      payments: [],
      currency: 'INR',
      sourceMessageId: email.id,
    }
  },
}
