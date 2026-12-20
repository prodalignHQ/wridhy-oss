import type { EnrichmentProvider, ParsedOrder } from './types.js'

/** The slice of a stored transaction the matcher needs. */
export interface MatchableTransaction {
  id: string
  date: Date
  /** Positive amount */
  amount: number
  type: 'debit' | 'credit'
  description: string
  merchant?: string | null
}

export interface MatchOptions {
  /** Amounts this close (in rupees) count as equal, to absorb rounding. Default 1 */
  amountTolerance?: number
  /** How many days before the order a transaction may be dated. Default 1 */
  daysBefore?: number
  /** How many days after the order a transaction may be dated. Default 4 (card postings lag) */
  daysAfter?: number
}

export interface OrderMatch {
  order: ParsedOrder
  transactionId: string
  /** `high`: exact amount, within a day, no equally good rival. Otherwise `low` */
  confidence: 'high' | 'low'
}

export interface MatchResult {
  matches: OrderMatch[]
  unmatched: ParsedOrder[]
}

const DAY_MS = 86_400_000
const IST_OFFSET_MS = 5.5 * 3_600_000

/** The calendar day an order was placed, in India, as a day number. */
function orderDay(date: Date): number {
  return Math.floor((date.getTime() + IST_OFFSET_MS) / DAY_MS)
}

/** Bank dates are calendar dates stored at local midnight, so read their local fields. */
function transactionDay(date: Date): number {
  return Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS)
}

/** Amounts an order may show up as: the whole bill, or any single payment of a split bill. */
function orderAmounts(order: ParsedOrder): number[] {
  return [order.totalPaid, ...order.payments.map((p) => p.amount)]
}

interface Candidate {
  order: ParsedOrder
  txn: MatchableTransaction
  amountDiff: number
  dayDiff: number
  score: number
}

/**
 * Pairs orders with bank transactions, one to one. A transaction is a candidate when
 * it is a debit whose narration names the order's vendor, its amount equals the bill
 * (within tolerance) and its date is close to the order date. Best pairs are taken
 * first, so two identical orders cannot claim the same transaction.
 */
export function matchOrders(
  orders: readonly ParsedOrder[],
  transactions: readonly MatchableTransaction[],
  providers: readonly EnrichmentProvider[],
  options: MatchOptions = {}
): MatchResult {
  const tolerance = options.amountTolerance ?? 1
  const daysBefore = options.daysBefore ?? 1
  const daysAfter = options.daysAfter ?? 4
  const providerById = new Map(providers.map((p) => [p.id, p]))

  const candidates: Candidate[] = []
  for (const order of orders) {
    const provider = providerById.get(order.provider)
    if (!provider) continue
    const placed = orderDay(order.orderedAt)
    for (const txn of transactions) {
      if (txn.type !== 'debit') continue
      if (!provider.matchesTransaction(`${txn.description} ${txn.merchant ?? ''}`)) continue
      const dayDiff = transactionDay(txn.date) - placed
      if (dayDiff < -daysBefore || dayDiff > daysAfter) continue
      const amountDiff = Math.min(...orderAmounts(order).map((a) => Math.abs(a - txn.amount)))
      if (amountDiff > tolerance) continue
      // Amount counts more than date: a same-day wrong amount is worse than an exact one a day later
      candidates.push({ order, txn, amountDiff, dayDiff, score: amountDiff * 10 + Math.abs(dayDiff) })
    }
  }
  candidates.sort((a, b) => a.score - b.score)

  const takenOrders = new Set<ParsedOrder>()
  const takenTxns = new Set<string>()
  const matches: OrderMatch[] = []
  for (const c of candidates) {
    if (takenOrders.has(c.order) || takenTxns.has(c.txn.id)) continue
    takenOrders.add(c.order)
    takenTxns.add(c.txn.id)

    // A rival is another candidate tying with this pair on either side
    const rival = candidates.some(
      (o) =>
        o !== c &&
        o.score === c.score &&
        (o.order === c.order || o.txn.id === c.txn.id)
    )
    const confident = c.amountDiff < 0.01 && Math.abs(c.dayDiff) <= 1 && !rival
    matches.push({ order: c.order, transactionId: c.txn.id, confidence: confident ? 'high' : 'low' })
  }

  return { matches, unmatched: orders.filter((o) => !takenOrders.has(o)) }
}
