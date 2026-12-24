import {
  db,
  households,
  transactions,
  transactionEnrichments,
  type EnrichmentItem,
  type EnrichmentCharge,
} from '@wridhy/db'
import { and, eq, gte, inArray, lt, isNotNull } from 'drizzle-orm'
import {
  getEnrichmentProvider,
  isApiProvider,
  isBrowserProvider,
  isEmailProvider,
  combineOrders,
  listEnrichmentProviders,
  matchOrders,
  resolveEnrichmentProviders,
  type ApiEnrichmentProvider,
  type BrowserEnrichmentProvider,
  type EmailEnrichmentProvider,
  type EnrichmentProvider,
  type MatchableTransaction,
  type ParsedOrder,
  type RawApiRecord,
} from '@wridhy/enrichers'
import { getHouseholdAccessibleAccounts } from '../lib/household-accounts.js'
import { GmailReconnectError, type Requester } from './gmail.service.js'
import { runApiSource } from './enrichment-sources/api.source.js'
import { runGmailSource } from './enrichment-sources/gmail.source.js'
import type { SourceProblem } from './enrichment-sources/types.js'

const DAY_MS = 86_400_000
export const MAX_ENRICH_RANGE_DAYS = 120

export class EnrichmentError extends Error {
  readonly code:
    | 'NO_PROVIDERS'
    | 'NO_MAILBOX'
    | 'NO_CREDENTIALS'
    | 'NEEDS_BROWSER'
    | 'NOT_ENABLED'
    | 'BAD_RANGE'
    | 'UNKNOWN_PROVIDER'
  constructor(code: EnrichmentError['code'], message: string) {
    super(message)
    this.name = 'EnrichmentError'
    this.code = code
  }
}

// ─── Opt-in ──────────────────────────────────────────────────────────────────

export async function getEnabledProviderIds(householdId: string): Promise<string[]> {
  const row = await db.query.households.findFirst({
    where: eq(households.id, householdId),
    columns: { enrichmentProviders: true },
  })
  const known = new Set(listEnrichmentProviders().map((p) => p.id))
  return (row?.enrichmentProviders ?? []).filter((id) => known.has(id))
}

export async function setEnabledProviderIds(householdId: string, ids: string[]): Promise<string[]> {
  const unknown = ids.filter((id) => !getEnrichmentProvider(id))
  if (unknown.length > 0) {
    throw new EnrichmentError('UNKNOWN_PROVIDER', `Unknown provider: ${unknown.join(', ')}`)
  }
  const unique = Array.from(new Set(ids))
  await db
    .update(households)
    .set({ enrichmentProviders: unique, updatedAt: new Date() })
    .where(eq(households.id, householdId))
  return unique
}

// ─── Dates ───────────────────────────────────────────────────────────────────

/** `YYYY-MM-DD` as a local-midnight Date, which is how statement dates are stored. */
function localDate(day: string): Date {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y!, m! - 1, d!)
}

// ─── Run ─────────────────────────────────────────────────────────────────────

export interface EnrichRangeParams extends Requester {
  /** YYYY-MM-DD, inclusive */
  from: string
  /** YYYY-MM-DD, inclusive */
  to: string
  /** Limit to some of the household's enabled providers. Default: all enabled */
  providerIds?: string[] | undefined
}

export interface UnmatchedOrderSummary {
  provider: string
  externalOrderId: string
  vendorName: string
  orderedAt: string
  totalAmount: number
  currency: string
  paymentMethod: string | null
}

export interface EnrichRangeResult {
  providers: string[]
  /** Gmail only: the mailboxes that were read */
  mailboxesScanned: string[]
  /** Gmail only: the mailboxes whose authorisation expired */
  needsReconnectEmails: string[]
  /** Gmail only: emails read, and the ones that were not an order the integration understands */
  emailsRead: number
  emailsSkipped: number
  /** Every source together: records read, and the ones that were not an order */
  recordsRead: number
  recordsSkipped: number
  /** Providers that could not be read this time, and why. Empty when all went well */
  problems: SourceProblem[]
  ordersFound: number
  /** Orders attached to a transaction in this run */
  enriched: number
  /** Of `enriched`, matches that are less certain and worth a look */
  lowConfidence: number
  /** Orders that were already attached earlier */
  alreadyEnriched: number
  /** Orders with no transaction in the range (kept, and matched by a later run) */
  unmatched: number
  /** Details of the unmatched orders from this run, sorted newest first */
  unmatchedOrders: UnmatchedOrderSummary[]
}

/**
 * Reads the vendors' orders for a date range, from whichever source each vendor uses
 * (the household's Gmail inboxes, a vendor's API), and attaches each order to the
 * bank transaction that paid for it. Safe to repeat: an order is stored once, and a
 * matched transaction is never overwritten.
 *
 * This function knows nothing about any one source. A source is run by a module in
 * `enrichment-sources/` that returns parsed orders; everything after that is shared.
 */
export async function enrichHouseholdRange(params: EnrichRangeParams): Promise<EnrichRangeResult> {
  const { userId, householdId, from, to } = params

  const fromDate = localDate(from)
  const toDate = localDate(to)
  const spanDays = (toDate.getTime() - fromDate.getTime()) / DAY_MS
  if (Number.isNaN(spanDays) || spanDays < 0) {
    throw new EnrichmentError('BAD_RANGE', 'The end date must not be before the start date.')
  }
  if (spanDays > MAX_ENRICH_RANGE_DAYS) {
    throw new EnrichmentError('BAD_RANGE', `Pick a range of at most ${MAX_ENRICH_RANGE_DAYS} days.`)
  }

  // Only providers the household opted in to are ever searched
  const enabled = await getEnabledProviderIds(householdId)
  const wanted = params.providerIds ? enabled.filter((id) => params.providerIds!.includes(id)) : enabled
  const selected: EnrichmentProvider[] = resolveEnrichmentProviders(wanted)
  if (selected.length === 0) {
    throw new EnrichmentError('NO_PROVIDERS', 'No order providers are enabled. Turn one on in Connectors first.')
  }

  // A payment posts up to a few days after the order, so look further back than the range
  const searchAfter = new Date(Date.UTC(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate() - 5))
  const searchBefore = new Date(Date.UTC(toDate.getFullYear(), toDate.getMonth(), toDate.getDate() + 3))

  const result: EnrichRangeResult = {
    providers: selected.map((p) => p.id),
    mailboxesScanned: [],
    needsReconnectEmails: [],
    emailsRead: 0,
    emailsSkipped: 0,
    recordsRead: 0,
    recordsSkipped: 0,
    problems: [],
    ordersFound: 0,
    enriched: 0,
    lowConfidence: 0,
    alreadyEnriched: 0,
    unmatched: 0,
    unmatchedOrders: [],
  }

  // 1. Run each kind of source for the providers that use it
  const emailProviders: EmailEnrichmentProvider[] = []
  const apiProviders: ApiEnrichmentProvider[] = []
  const browserProviders: BrowserEnrichmentProvider[] = []
  for (const provider of selected) {
    if (isEmailProvider(provider)) emailProviders.push(provider)
    else if (isApiProvider(provider)) apiProviders.push(provider)
    else if (isBrowserProvider(provider)) browserProviders.push(provider)
    else {
      // A new kind of source was added to the package without a runner here
      const unhandled: never = provider
      throw new Error(`No runner for the source of provider ${(unhandled as EnrichmentProvider).id}`)
    }
  }
  // A browser-synced vendor is never fetched by the server: its records arrive from the user's
  // browser (`pushBrowserRecords`). Say so rather than reporting nothing.
  if (browserProviders.length > 0 && browserProviders.length === selected.length) {
    throw new EnrichmentError(
      'NEEDS_BROWSER',
      `${browserProviders.map((p) => p.displayName).join(', ')} ${browserProviders.length > 1 ? 'are' : 'is'} synced from your browser: use the Sync bookmark in Settings → Connectors.`
    )
  }
  for (const provider of browserProviders) {
    result.problems.push({
      providerId: provider.id,
      kind: 'NEEDS_BROWSER',
      message: `${provider.displayName} is synced from your browser: use the Sync bookmark in Settings → Connectors.`,
    })
  }
  const window = { userId, householdId, from: searchAfter, to: searchBefore }
  const gmail = await runGmailSource(emailProviders, window)
  const api = await runApiSource(apiProviders, window)

  result.mailboxesScanned = gmail.scanned
  result.needsReconnectEmails = gmail.needsReconnect
  result.emailsRead = gmail.recordsRead
  result.emailsSkipped = gmail.recordsSkipped
  for (const outcome of [gmail, api]) {
    result.recordsRead += outcome.recordsRead
    result.recordsSkipped += outcome.recordsSkipped
    result.problems.push(...outcome.problems)
  }

  // Nothing could be read because nothing is connected: say what to connect
  const unreachable = new Set(result.problems.filter((p) => p.kind === 'NOT_CONNECTED').map((p) => p.providerId))
  if (selected.filter((p) => !isBrowserProvider(p)).every((p) => unreachable.has(p.id))) {
    if (emailProviders.length > 0) throw new EnrichmentError('NO_MAILBOX', 'Connect a Gmail account first.')
    throw new EnrichmentError('NO_CREDENTIALS', result.problems.map((p) => p.message).join(' '))
  }

  // The same order can reach two inboxes, or be found by two runs; keep one
  const orders = new Map<string, ParsedOrder>()
  for (const order of [...gmail.orders, ...api.orders]) {
    const key = `${order.provider}:${order.externalOrderId}`
    if (!orders.has(key)) orders.set(key, order)
  }
  result.ordersFound = orders.size
  if (orders.size === 0) return result

  await attachOrders({
    userId,
    householdId,
    found: Array.from(orders.values()),
    transactionsFrom: fromDate,
    transactionsTo: toDate,
    selected,
    result,
  })
  return result
}

interface AttachParams extends Requester {
  found: ParsedOrder[]
  /** Inclusive local days: the bank transactions an order may be matched to */
  transactionsFrom: Date
  transactionsTo: Date
  selected: EnrichmentProvider[]
  /** Counters are added to this */
  result: EnrichRangeResult
}

/**
 * The part every source shares: drop the orders already attached, match the rest to the
 * household's bank transactions, and store them (matched or not). Safe to repeat.
 */
async function attachOrders(params: AttachParams): Promise<void> {
  const { userId, householdId, found, selected, result } = params
  const fromDate = params.transactionsFrom
  const toDate = params.transactionsTo

  // Orders a vendor may charge as one payment (same `paymentGroup`): tried one by one first, then
  // together as one combined order if the bank shows a single debit for the lot
  const groupParts = new Map<string, ParsedOrder[]>()
  for (const o of found) {
    if (!o.paymentGroup) continue
    const key = `${o.provider}:${o.paymentGroup}`
    groupParts.set(key, [...(groupParts.get(key) ?? []), o])
  }
  const groups = [...groupParts.values()].filter((parts) => parts.length >= 2).map((parts) => ({ parts, combined: combineOrders(parts) }))

  // Drop orders already attached; keep ones stored earlier without a transaction
  const existing = await db.query.transactionEnrichments.findMany({
    where: and(
      eq(transactionEnrichments.householdId, householdId),
      inArray(transactionEnrichments.externalOrderId, [...found, ...groups.map((g) => g.combined)].map((o) => o.externalOrderId))
    ),
    columns: { id: true, provider: true, externalOrderId: true, transactionId: true },
  })
  const existingByKey = new Map(existing.map((e) => [`${e.provider}:${e.externalOrderId}`, e]))
  // Parts of a group that an earlier run already attached as one combined order
  const inAttachedGroup = new Set(
    groups.filter((g) => existingByKey.get(`${g.combined.provider}:${g.combined.externalOrderId}`)?.transactionId).flatMap((g) => g.parts)
  )
  const pending = found.filter((o) => {
    if (inAttachedGroup.has(o)) {
      result.alreadyEnriched++
      return false
    }
    const row = existingByKey.get(`${o.provider}:${o.externalOrderId}`)
    if (row?.transactionId) {
      result.alreadyEnriched++
      return false
    }
    return true
  })

  // 3. Transactions in the range that the user can see and that have no order yet
  const accounts = await getHouseholdAccessibleAccounts(householdId, userId)
  const accountIds = accounts.map((a) => a.id)
  const rows = accountIds.length
    ? await db.query.transactions.findMany({
        where: and(
          eq(transactions.householdId, householdId),
          inArray(transactions.accountId, accountIds),
          eq(transactions.type, 'debit'),
          gte(transactions.date, fromDate),
          lt(transactions.date, new Date(toDate.getFullYear(), toDate.getMonth(), toDate.getDate() + 1))
        ),
        columns: { id: true, date: true, amount: true, type: true, description: true, merchant: true },
      })
    : []
  const taken = rows.length
    ? new Set(
        (
          await db
            .select({ transactionId: transactionEnrichments.transactionId })
            .from(transactionEnrichments)
            .where(
              and(
                eq(transactionEnrichments.householdId, householdId),
                isNotNull(transactionEnrichments.transactionId),
                inArray(transactionEnrichments.transactionId, rows.map((r) => r.id))
              )
            )
        ).map((r) => r.transactionId)
      )
    : new Set<string | null>()
  const candidates: MatchableTransaction[] = rows
    .filter((r) => !taken.has(r.id))
    .map((r) => ({
      id: r.id,
      date: r.date,
      amount: Number(r.amount),
      type: r.type,
      description: r.description,
      merchant: r.merchant,
    }))

  // 4. Match and store
  const { matches, unmatched } = matchOrders(pending, candidates, selected)
  const matchByOrder = new Map(matches.map((m) => [m.order, m]))

  // Orders of a group that matched nothing alone: try them as one payment, on the transactions left
  const spent = new Set(matches.map((m) => m.transactionId))
  const pendingSet = new Set(pending)
  const combinable = groups.filter((g) => g.parts.every((p) => pendingSet.has(p) && !matchByOrder.has(p)))
  const combinedMatches = combinable.length
    ? matchOrders(combinable.map((g) => g.combined), candidates.filter((c) => !spent.has(c.id)), selected).matches
    : []
  const combinedByOrder = new Map(combinedMatches.map((m) => [m.order, m]))
  const mergedParts = new Set<ParsedOrder>()

  const rowFor = (order: ParsedOrder, match: { transactionId: string; confidence: string } | undefined) => ({
    householdId,
    userId,
    transactionId: match?.transactionId ?? null,
    provider: order.provider,
    category: order.category,
    externalOrderId: order.externalOrderId,
    vendorName: order.vendorName,
    vendorAddress: order.vendorAddress,
    orderedAt: order.orderedAt,
    totalAmount: order.totalPaid.toFixed(2),
    currency: order.currency,
    paymentMethod: order.payments.map((p) => p.method).join(', ') || null,
    items: order.items satisfies EnrichmentItem[],
    charges: order.charges satisfies EnrichmentCharge[],
    details: order.details ?? [],
    matchConfidence: match?.confidence ?? null,
    sourceType: getEnrichmentProvider(order.provider)?.source.type ?? 'gmail',
    sourceRecordId: order.sourceMessageId,
  })

  for (const { parts, combined } of combinable) {
    const match = combinedByOrder.get(combined)
    if (!match) continue
    try {
      // The parts may have been stored unmatched by an earlier run: replace them with the one order
      const stale = parts.flatMap((p) => {
        const row = existingByKey.get(`${p.provider}:${p.externalOrderId}`)
        return row && !row.transactionId ? [row.id] : []
      })
      if (stale.length) await db.delete(transactionEnrichments).where(inArray(transactionEnrichments.id, stale))
      await db.insert(transactionEnrichments).values(rowFor(combined, match)).onConflictDoNothing()
    } catch (err) {
      console.warn(`Enrichment: could not store combined order ${combined.externalOrderId}:`, err)
      continue
    }
    parts.forEach((p) => mergedParts.add(p))
    result.enriched++
    if (match.confidence === 'low') result.lowConfidence++
  }

  for (const order of pending) {
    if (mergedParts.has(order)) continue
    const match = matchByOrder.get(order)
    const stored = existingByKey.get(`${order.provider}:${order.externalOrderId}`)
    try {
      if (stored) {
        // Known from an earlier run but unmatched: only fill in the transaction
        if (match) {
          await db
            .update(transactionEnrichments)
            .set({ transactionId: match.transactionId, matchConfidence: match.confidence })
            .where(eq(transactionEnrichments.id, stored.id))
        }
      } else {
        await db.insert(transactionEnrichments).values(rowFor(order, match)).onConflictDoNothing()
      }
    } catch (err) {
      console.warn(`Enrichment: could not store order ${order.externalOrderId}:`, err)
      continue
    }
    if (match) {
      result.enriched++
      if (match.confidence === 'low') result.lowConfidence++
    }
  }
  const unmatchedOrders = unmatched.filter((o) => !mergedParts.has(o))
  result.unmatched = unmatchedOrders.length
  result.unmatchedOrders = unmatchedOrders
    .slice()
    .sort((a, b) => b.orderedAt.getTime() - a.orderedAt.getTime())
    .map((o) => ({
      provider: o.provider,
      externalOrderId: o.externalOrderId,
      vendorName: o.vendorName,
      orderedAt: o.orderedAt.toISOString(),
      totalAmount: Number(o.totalPaid.toFixed(2)),
      currency: o.currency,
      paymentMethod: o.payments.map((p) => p.method).join(', ') || null,
    }))
}

// ─── Pushed from the user's browser ──────────────────────────────────────────

/**
 * The order ids of a browser-synced vendor that are already attached to a transaction, for a
 * date range, so the next sync can skip them instead of reading them again. A combined order
 * (`idA+idB`) counts for each of its parts. Orders stored without a transaction are not listed:
 * they are worth reading again, since a newly imported statement may now match them.
 */
export async function listSyncedOrderIds(params: { householdId: string; providerId: string; from: string; to: string }): Promise<string[]> {
  const provider = getEnrichmentProvider(params.providerId)
  if (!provider || !isBrowserProvider(provider)) {
    throw new EnrichmentError('UNKNOWN_PROVIDER', 'This provider is not synced from the browser.')
  }
  const fromDate = localDate(params.from)
  const toDate = localDate(params.to)
  // A day of slack each way: the range is in local days, the order time is exact
  const rows = await db
    .select({ id: transactionEnrichments.externalOrderId })
    .from(transactionEnrichments)
    .where(
      and(
        eq(transactionEnrichments.householdId, params.householdId),
        eq(transactionEnrichments.provider, provider.id),
        isNotNull(transactionEnrichments.transactionId),
        gte(transactionEnrichments.orderedAt, new Date(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate() - 1)),
        lt(transactionEnrichments.orderedAt, new Date(toDate.getFullYear(), toDate.getMonth(), toDate.getDate() + 2))
      )
    )
  return Array.from(new Set(rows.flatMap((r) => r.id.split('+'))))
}

/** Records accepted in one push */
export const MAX_PUSHED_RECORDS = 200

export interface PushedRecord {
  id: string
  /** ISO time */
  occurredAt: string
  body?: unknown
}

export interface PushBrowserParams extends Requester {
  providerId: string
  /** YYYY-MM-DD, inclusive: the range the browser was asked to read */
  from: string
  to: string
  records: PushedRecord[]
}

/**
 * Takes the records a household's browser read from a vendor's site (see `BrowserSource`),
 * turns them into orders with the provider's own `parse`, and attaches them to bank
 * transactions like any other source. The vendor is never called from here. Orders that match
 * nothing yet are stored, and matched when the same orders are synced again after the
 * statement is imported.
 */
export async function pushBrowserRecords(params: PushBrowserParams): Promise<EnrichRangeResult> {
  const { userId, householdId, providerId, records } = params
  const provider = getEnrichmentProvider(providerId)
  if (!provider || !isBrowserProvider(provider)) {
    throw new EnrichmentError('UNKNOWN_PROVIDER', 'This provider is not synced from the browser.')
  }
  if (!(await getEnabledProviderIds(householdId)).includes(provider.id)) {
    throw new EnrichmentError('NOT_ENABLED', `Turn ${provider.displayName} on in Connectors first.`)
  }
  const fromDate = localDate(params.from)
  const toDate = localDate(params.to)
  const spanDays = (toDate.getTime() - fromDate.getTime()) / DAY_MS
  if (Number.isNaN(spanDays) || spanDays < 0) {
    throw new EnrichmentError('BAD_RANGE', 'The end date must not be before the start date.')
  }
  if (spanDays > MAX_ENRICH_RANGE_DAYS) {
    throw new EnrichmentError('BAD_RANGE', `Pick a range of at most ${MAX_ENRICH_RANGE_DAYS} days.`)
  }

  const result: EnrichRangeResult = {
    providers: [provider.id],
    mailboxesScanned: [],
    needsReconnectEmails: [],
    emailsRead: 0,
    emailsSkipped: 0,
    recordsRead: records.length,
    recordsSkipped: 0,
    problems: [],
    ordersFound: 0,
    enriched: 0,
    lowConfidence: 0,
    alreadyEnriched: 0,
    unmatched: 0,
    unmatchedOrders: [],
  }

  const orders = new Map<string, ParsedOrder>()
  for (const raw of records.slice(0, MAX_PUSHED_RECORDS)) {
    const when = new Date(raw.occurredAt)
    const record: RawApiRecord = { id: raw.id, occurredAt: Number.isNaN(when.getTime()) ? new Date() : when, body: raw.body ?? null }
    let order: ParsedOrder | null = null
    try {
      order = await provider.parse(record)
    } catch (err) {
      console.warn(`Enrichment: ${provider.id} could not read record ${raw.id}:`, err)
    }
    if (order) orders.set(`${order.provider}:${order.externalOrderId}`, order)
    else result.recordsSkipped++
  }
  result.ordersFound = orders.size
  if (orders.size === 0) return result

  // A payment posts a few days after the order, and a statement may start a day early
  await attachOrders({
    userId,
    householdId,
    found: Array.from(orders.values()),
    transactionsFrom: new Date(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate() - 1),
    transactionsTo: new Date(toDate.getFullYear(), toDate.getMonth(), toDate.getDate() + 5),
    selected: [provider],
    result,
  })
  return result
}

// ─── After an import ─────────────────────────────────────────────────────────

/** An import must not wait on Gmail for long; the run is safe to repeat later. */
const AFTER_IMPORT_TIMEOUT_MS = 25_000

/**
 * Attaches order details to freshly imported transactions, for households that
 * opted in. Best effort: it never throws and returns null when there was nothing
 * to do (no provider enabled, no mailbox, a failure) so an import is never held
 * back or failed by it.
 */
export async function enrichAfterImport(
  params: Requester & { ranges: Array<{ from: string; to: string }> }
): Promise<EnrichRangeResult | null> {
  const { userId, householdId, ranges } = params
  if (ranges.length === 0) return null

  try {
    if ((await getEnabledProviderIds(householdId)).length === 0) return null

    const from = ranges.map((r) => r.from).sort()[0]!
    const latest = ranges.map((r) => r.to).sort().reverse()[0]!
    // A very long span would be refused; keep the most recent part of it
    const floor = new Date(localDate(latest).getTime() - MAX_ENRICH_RANGE_DAYS * DAY_MS)
    const floorDay = `${floor.getFullYear()}-${String(floor.getMonth() + 1).padStart(2, '0')}-${String(floor.getDate()).padStart(2, '0')}`

    let timer: ReturnType<typeof setTimeout> | undefined
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), AFTER_IMPORT_TIMEOUT_MS)
    })
    try {
      return await Promise.race([
        enrichHouseholdRange({ userId, householdId, from: from < floorDay ? floorDay : from, to: latest }),
        timeout,
      ])
    } finally {
      clearTimeout(timer)
    }
  } catch (err) {
    // No mailbox or an expired grant are expected and not worth a log line
    if (!(err instanceof EnrichmentError) && !(err instanceof GmailReconnectError)) {
      console.warn('Enrichment after import failed:', err)
    }
    return null
  }
}
