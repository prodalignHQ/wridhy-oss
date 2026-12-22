/**
 * Blinkit (quick-commerce groceries). Orders are read in the household's own browser, on
 * blinkit.com, by the script in blinkit.browser-script.ts (Blinkit's API sits behind a bot
 * challenge that a server cannot pass, and its login needs an OTP). This file turns the raw
 * records that script returns into orders. Design notes: docs/customization/BLINKIT.md.
 *
 * A record is one Blinkit order (a cart can hold several, each charged separately):
 *   { orderId, cartId, status, card, detail }
 *   card   one order-history card, with the total and the first few item names
 *   detail the order-details response with every item, the bill and the payment (may be null)
 */
import { parseMoney } from '../html.js'
import type { BrowserEnrichmentProvider, OrderCharge, OrderDetail, OrderItem, ParsedOrder, RawApiRecord } from '../types.js'
import { BLINKIT_BROWSER_SCRIPT } from './blinkit.browser-script.js'

type Node = Record<string, unknown>

const isObj = (v: unknown): v is Node => Boolean(v) && typeof v === 'object' && !Array.isArray(v)
const clean = (s: string) => s.replace(/\s+/g, ' ').trim()

/** `node[key].text`, when it is a string */
function textOf(node: unknown, key: string): string | null {
  if (!isObj(node)) return null
  const v = node[key]
  return isObj(v) && typeof v['text'] === 'string' ? clean(v['text']) : null
}

/** The first `key.text` anywhere under `node`, depth first. */
function firstText(node: unknown, key: string): string | null {
  const direct = textOf(node, key)
  if (direct !== null) return direct
  const children = Array.isArray(node) ? node : isObj(node) ? Object.values(node) : []
  for (const child of children) {
    const found = firstText(child, key)
    if (found !== null) return found
  }
  return null
}

/** Every `image.accessibility_text.text` under `node`, in order: the item names on a history card. */
function thumbnailNames(node: unknown, out: string[] = []): string[] {
  if (Array.isArray(node)) node.forEach((n) => thumbnailNames(n, out))
  else if (isObj(node)) {
    const image = node['image']
    if (isObj(image)) {
      const name = textOf(image, 'accessibility_text')
      if (name) out.push(name)
    }
    Object.values(node).forEach((n) => thumbnailNames(n, out))
  }
  return out
}

/** The "+8" tile at the end of a card's thumbnails: how many items are not shown. */
function hiddenCount(node: unknown): number {
  const text = firstText(node, 'center_text')
  const m = text ? /^\+\s*(\d+)$/.exec(text) : null
  return m ? Number(m[1]) : 0
}

/** `-₹272` / `+₹14` / `₹1,433` / `FREE`. Free is 0. Anything else is not an amount. */
function signedMoney(text: string): number | null {
  if (/^free$/i.test(text.trim())) return 0
  const value = parseMoney(text.replace(/^[+-]\s*/, ''))
  if (value === null) return null
  return /^-/.test(text.trim()) ? -value : value
}

/** "~~<regular-200|{grey-600|₹55}>~~ ₹47" is a struck-through MRP then the billed price. */
function billedAmount(text: string | null): number | null {
  if (!text) return null
  return parseMoney(text.replace(/~~.*?~~/g, '').trim())
}

/** "200 g x 2" and "2 x 60 pulls x 1": the quantity is the trailing "x N", since pack sizes contain "x" too. */
function quantityOf(text: string | null): number {
  const m = text ? /\bx\s*(\d+)\s*$/i.exec(text) : null
  return m ? Math.max(1, Number(m[1])) : 1
}

const MONTHS: Record<string, number> = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 }

/** "placed on Sun, 20 Dec'26, 8:55 PM" (India time) to a Date, or null. */
function parsePlaced(text: string | null): Date | null {
  const m = text ? /(\d{1,2})\s+([A-Za-z]{3})[a-z]*'?(\d{2}),?\s+(\d{1,2}):(\d{2})\s*([AP]M)/i.exec(text) : null
  if (!m) return null
  const month = MONTHS[m[2]!.toLowerCase()]
  if (month === undefined) return null
  const hour = (Number(m[4]) % 12) + (m[6]!.toUpperCase() === 'PM' ? 12 : 0)
  // India has no daylight saving: UTC+5:30 all year
  const utc = Date.UTC(2000 + Number(m[3]), month, Number(m[1]), hour, Number(m[5])) - 330 * 60_000
  return new Date(utc)
}

const BILL_SUMMARY = /^(mrp|item total|bill total|product discount|total)$/i

function chargeKind(label: string, amount: number): OrderCharge['kind'] {
  if (amount < 0 || /discount|saving|coupon|promo|cashback/i.test(label)) return 'discount'
  if (/\b(gst|tax|cess)\b/i.test(label)) return 'tax'
  if (/fee|charge|surge|packaging|tip/i.test(label)) return 'fee'
  return 'other'
}

interface Detail {
  items: OrderItem[]
  charges: OrderCharge[]
  billTotal: number | null
  savings: number | null
  orderRef: string | null
  delivered: string | null
  payment: string | null
  placedAt: Date | null
}

/** Reads an order-details response: a flat list of snippets, each with a widget_type. */
function readDetail(detail: unknown): Detail | null {
  const snippets = isObj(detail) && isObj(detail['response']) ? detail['response']['snippets'] : undefined
  if (!Array.isArray(snippets)) return null

  const out: Detail = {
    items: [], charges: [], billTotal: null, savings: null,
    orderRef: null, delivered: null, payment: null, placedAt: null,
  }
  let expectRef = false // the "Order id" row has its value in the next row, as a button
  for (const snippet of snippets) {
    if (!isObj(snippet) || !isObj(snippet['data'])) continue
    const type = snippet['widget_type']
    const data = snippet['data']

    if (type === 'z_v3_image_text_snippet_type_30') {
      const name = textOf(data, 'title')
      if (name) out.items.push({ name, quantity: quantityOf(textOf(data, 'subtitle1')), amount: billedAmount(textOf(data, 'subtitle3')) })
    } else if (type === 'cart_bill_item') {
      const label = textOf(data, 'left_header')
      const amount = signedMoney(textOf(data, 'right_header') ?? '')
      if (!label || amount === null) continue
      if (/^bill total$/i.test(label)) out.billTotal = amount
      else if (/^product discount$/i.test(label)) out.savings = Math.abs(amount)
      else if (!BILL_SUMMARY.test(label)) out.charges.push({ label, amount, kind: chargeKind(label, amount) })
    } else if (type === 'v2_restaurant_card_vr_type_4') {
      const title = textOf(data, 'title')
      const button = textOf(data, 'button')
      if (title === 'Order summary') out.delivered = textOf(data, 'subtitle1')
      else if (title === 'Payment') out.payment = textOf(data, 'subtitle2')
      else if (title === 'Order placed') out.placedAt = parsePlaced(textOf(data, 'subtitle2'))
      else if (title === 'Order id') expectRef = true
      else if (expectRef && button && /^ORD/i.test(button)) {
        out.orderRef = button
        expectRef = false
      }
    }
  }
  return out.items.length > 0 || out.billTotal !== null ? out : null
}

async function parse(record: RawApiRecord): Promise<ParsedOrder | null> {
  const body = record.body
  if (!isObj(body)) return null
  const orderId = typeof body['orderId'] === 'string' ? body['orderId'] : null
  if (!orderId || body['status'] !== 'DELIVERED') return null

  const card = body['card']
  const detail = readDetail(body['detail'])
  const cardTotal = parseMoney(firstText(card, 'left_underlined_subtitle') ?? '')
  const totalPaid = detail?.billTotal ?? cardTotal
  if (totalPaid === null || totalPaid <= 0) return null

  // The order-details response is the full bill. Without it there are only the thumbnails on the history card
  const items: OrderItem[] =
    detail && detail.items.length > 0
      ? detail.items
      : thumbnailNames(card).map((name) => ({ name, quantity: 1, amount: null }))
  if (items.length === 0) return null

  const details: OrderDetail[] = []
  if (detail?.orderRef) details.push({ label: 'Order ref', value: detail.orderRef })
  if (detail?.delivered) details.push({ label: 'Delivery', value: detail.delivered })
  if (detail?.savings) details.push({ label: 'Savings', value: `₹${detail.savings}` })
  if (!detail) {
    const hidden = hiddenCount(card)
    if (hidden > 0) details.push({ label: 'More items', value: `${hidden} more not listed` })
  }
  if (typeof body['cartId'] === 'string') details.push({ label: 'Cart', value: body['cartId'] })

  const method = detail?.payment ? clean(detail.payment.replace(/^paid via\s*/i, '')) : ''

  return {
    provider: 'blinkit',
    category: 'groceries',
    externalOrderId: orderId,
    vendorName: 'Blinkit',
    // "Deliver to" is the customer's address, not the store's
    vendorAddress: null,
    orderedAt: detail?.placedAt ?? record.occurredAt,
    items,
    charges: detail?.charges ?? [],
    totalPaid,
    payments: [{ method: method || 'Unknown', amount: totalPaid }],
    currency: 'INR',
    details,
    sourceMessageId: record.id,
    // Blinkit can split one cart across stores and still take one payment
    ...(typeof body['cartId'] === 'string' ? { paymentGroup: body['cartId'] } : {}),
  }
}

export const blinkitProvider: BrowserEnrichmentProvider = {
  // Stored on every order and in each household's opt-in list. Never change it.
  id: 'blinkit',
  displayName: 'Blinkit',
  category: 'groceries',
  source: {
    type: 'browser',
    origin: 'https://blinkit.com',
    openUrl: 'https://blinkit.com/account/orders',
    script: BLINKIT_BROWSER_SCRIPT,
  },
  // Blinkit's legal entity is Blink Commerce (formerly Grofers). Check against a real narration.
  matchesTransaction: (text) => /blinkit|blink\s*commerce|grofers/i.test(text),
  // Delivered in minutes, but cards post a few days later
  matchOptions: { daysBefore: 1, daysAfter: 3 },
  parse,
}
