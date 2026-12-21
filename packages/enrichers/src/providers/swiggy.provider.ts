import { htmlToLines, parseMoney } from '../html.js'
import type { EmailEnrichmentProvider, OrderCharge, OrderItem, OrderPayment, ParsedOrder, RawEmail } from '../types.js'

const FREE = /^free$/i

function readAmount(line: string | undefined): number | null {
  if (line === undefined) return null
  if (FREE.test(line)) return 0
  return parseMoney(line)
}

function chargeKind(label: string, amount: number): OrderCharge['kind'] {
  if (amount < 0 || /discount|coupon|saved/i.test(label)) return 'discount'
  if (/\btax(es)?\b|gst/i.test(label) && !/with gst/i.test(label)) return 'tax'
  return 'fee'
}

/**
 * Swiggy order emails carry the whole bill in the HTML, so the PDF invoice
 * (which shows pre-discount values) is not needed.
 *
 * Layout, as text lines:
 *   ORDER JOURNEY / <restaurant> / <address> / <time> / ... / Order ID: / <id>
 *   BILL DETAILS / (<label> / <amount>)* / Paid Via <method> / <amount> / Disclaimer
 *
 * Only restaurant orders are read. Instamart and other templates have no
 * "BILL DETAILS" block in this shape and are skipped.
 */
export const swiggyProvider: EmailEnrichmentProvider = {
  id: 'swiggy',
  displayName: 'Swiggy',
  category: 'food',
  source: { type: 'gmail', senders: ['swiggy.in'], searchHint: 'subject:(order)' },

  matchesTransaction(text) {
    return /swiggy|bundl\s*tech/i.test(text)
  },

  async parse(email: RawEmail): Promise<ParsedOrder | null> {
    if (!email.html) return null
    const lines = htmlToLines(email.html)

    const billStart = lines.findIndex((l) => /^bill details$/i.test(l))
    const journey = lines.findIndex((l) => /^order journey$/i.test(l))
    if (billStart < 0 || journey < 0) return null

    const orderIdIdx = lines.findIndex((l) => /^order id:?/i.test(l))
    if (orderIdIdx < 0) return null
    const inline = lines[orderIdIdx]!.match(/order id:?\s*(\d{6,})/i)
    const externalOrderId = inline?.[1] ?? lines[orderIdIdx + 1]?.match(/^\d{6,}$/)?.[0]
    if (!externalOrderId) return null

    const vendorName = lines[journey + 1]
    if (!vendorName) return null
    const addressLine = lines[journey + 2]
    // The line after the name is the restaurant address unless it is already the time
    const vendorAddress = addressLine && !/^[A-Z][a-z]{2} \d{1,2},/.test(addressLine) ? addressLine : null

    let end = lines.findIndex((l, i) => i > billStart && /^disclaimer/i.test(l))
    if (end < 0) end = lines.length

    const items: OrderItem[] = []
    const charges: OrderCharge[] = []
    const payments: OrderPayment[] = []

    for (let i = billStart + 1; i < end; ) {
      const label = lines[i]!
      const amount = readAmount(lines[i + 1])
      // A label with no amount is a heading (e.g. a restaurant in a multi-restaurant order)
      if (amount === null) {
        i += 1
        continue
      }
      i += 2

      const paid = label.match(/^paid via\s*(.*)$/i)
      if (paid) {
        payments.push({ method: paid[1]?.trim() || 'Unknown', amount })
        continue
      }
      const item = label.match(/^(.*\S)\s+x\s*(\d+)$/i)
      if (item) {
        items.push({ name: item[1]!, quantity: Number(item[2]), amount })
        continue
      }
      charges.push({ label, amount, kind: chargeKind(label, amount) })
    }

    if (items.length === 0 || payments.length === 0) return null
    const totalPaid = Math.round(payments.reduce((sum, p) => sum + p.amount, 0) * 100) / 100

    return {
      provider: 'swiggy',
      category: 'food',
      externalOrderId,
      vendorName,
      vendorAddress,
      orderedAt: email.receivedAt,
      items,
      charges,
      totalPaid,
      payments,
      currency: 'INR',
      sourceMessageId: email.id,
    }
  },
}
