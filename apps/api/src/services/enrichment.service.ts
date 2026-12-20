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
  buildEnrichmentSearchQuery,
  getEnrichmentProvider,
  listEnrichmentProviders,
  matchOrders,
  resolveEnrichmentProviders,
  type EmailAttachment,
  type EnrichmentProvider,
  type MatchableTransaction,
  type ParsedOrder,
  type RawEmail,
} from '@wridhy/enrichers'
import { getHouseholdAccessibleAccounts } from '../lib/household-accounts.js'
import {
  GmailReconnectError,
  MESSAGE_FETCH_CONCURRENCY,
  getEligibleConnections,
  getValidAccessToken,
  mapWithConcurrency,
  type GmailMessagePart,
  type Requester,
} from './gmail.service.js'

const DAY_MS = 86_400_000
/** Emails kept per mailbox per run; vendors send a handful a month, so this is generous */
const MAX_MESSAGES_PER_MAILBOX = 500
export const MAX_ENRICH_RANGE_DAYS = 120

export class EnrichmentError extends Error {
  readonly code: 'NO_PROVIDERS' | 'NO_MAILBOX' | 'BAD_RANGE' | 'UNKNOWN_PROVIDER'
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

// ─── Gmail → RawEmail ────────────────────────────────────────────────────────

interface GmailFullMessage {
  id: string
  internalDate?: string
  payload?: GmailMessagePart & { headers?: Array<{ name: string; value: string }> }
}

function decodeBody(data: string | undefined): string | null {
  return data ? Buffer.from(data, 'base64url').toString('utf8') : null
}

function findBody(part: GmailMessagePart | undefined, mimeType: string): string | null {
  if (!part) return null
  if (part.mimeType === mimeType && part.body?.data) return decodeBody(part.body.data)
  for (const child of part.parts ?? []) {
    const found = findBody(child, mimeType)
    if (found) return found
  }
  return null
}

function collectAttachments(
  part: GmailMessagePart | undefined,
  load: (attachmentId: string) => Promise<Uint8Array>,
  acc: EmailAttachment[] = []
): EmailAttachment[] {
  if (!part) return acc
  if (part.filename && part.body?.attachmentId) {
    const attachmentId = part.body.attachmentId
    acc.push({
      filename: part.filename,
      mimeType: part.mimeType ?? 'application/octet-stream',
      getData: () => load(attachmentId),
    })
  }
  for (const child of part.parts ?? []) collectAttachments(child, load, acc)
  return acc
}

function toRawEmail(msg: GmailFullMessage, accessToken: string): RawEmail {
  const headers = msg.payload?.headers ?? []
  const header = (name: string) => headers.find((h) => h.name.toLowerCase() === name)?.value ?? ''
  const load = async (attachmentId: string) => {
    const res = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${msg.id}/attachments/${attachmentId}`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    )
    if (!res.ok) throw new Error(`Failed to download attachment (${res.status})`)
    const json = (await res.json()) as { data?: string }
    return new Uint8Array(Buffer.from(json.data ?? '', 'base64url'))
  }
  return {
    id: msg.id,
    from: header('from'),
    subject: header('subject'),
    receivedAt: msg.internalDate ? new Date(Number(msg.internalDate)) : new Date(),
    html: findBody(msg.payload, 'text/html'),
    text: findBody(msg.payload, 'text/plain'),
    attachments: collectAttachments(msg.payload, load),
  }
}

async function listMessageIds(accessToken: string, query: string): Promise<string[]> {
  const ids: string[] = []
  let pageToken: string | undefined
  do {
    const url = new URL('https://gmail.googleapis.com/gmail/v1/users/me/messages')
    url.searchParams.set('q', query)
    url.searchParams.set('maxResults', '100')
    if (pageToken) url.searchParams.set('pageToken', pageToken)
    const res = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } })
    if (!res.ok) break
    const json = (await res.json()) as { messages?: Array<{ id: string }>; nextPageToken?: string }
    ids.push(...(json.messages ?? []).map((m) => m.id))
    pageToken = json.nextPageToken
  } while (pageToken && ids.length < MAX_MESSAGES_PER_MAILBOX)
  return ids.slice(0, MAX_MESSAGES_PER_MAILBOX)
}

// ─── Dates ───────────────────────────────────────────────────────────────────

const gmailDate = (d: Date) =>
  `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${String(d.getUTCDate()).padStart(2, '0')}`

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

export interface EnrichRangeResult {
  providers: string[]
  mailboxesScanned: string[]
  needsReconnectEmails: string[]
  emailsRead: number
  /** Emails that were not an order this integration understands */
  emailsSkipped: number
  ordersFound: number
  /** Orders attached to a transaction in this run */
  enriched: number
  /** Of `enriched`, matches that are less certain and worth a look */
  lowConfidence: number
  /** Orders that were already attached earlier */
  alreadyEnriched: number
  /** Orders with no transaction in the range (kept, and matched by a later run) */
  unmatched: number
}

/**
 * Reads the vendors' order emails for a date range from the household's Gmail
 * inboxes, and attaches each order to the bank transaction that paid for it.
 * Safe to repeat: an order is stored once, and a matched transaction is never
 * overwritten.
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

  const connections = (await getEligibleConnections({ userId, householdId })).filter((c) => !c.needsReconnect)
  if (connections.length === 0) {
    throw new EnrichmentError('NO_MAILBOX', 'Connect a Gmail account first.')
  }

  // A payment posts up to a few days after the order, so look further back than the range
  const searchAfter = new Date(Date.UTC(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate() - 5))
  const searchBefore = new Date(Date.UTC(toDate.getFullYear(), toDate.getMonth(), toDate.getDate() + 3))
  const query = buildEnrichmentSearchQuery(selected, gmailDate(searchAfter), gmailDate(searchBefore))

  const result: EnrichRangeResult = {
    providers: selected.map((p) => p.id),
    mailboxesScanned: [],
    needsReconnectEmails: [],
    emailsRead: 0,
    emailsSkipped: 0,
    ordersFound: 0,
    enriched: 0,
    lowConfidence: 0,
    alreadyEnriched: 0,
    unmatched: 0,
  }

  // 1. Fetch and parse the emails of every mailbox
  const orders = new Map<string, ParsedOrder>()
  for (const conn of connections) {
    let accessToken: string
    try {
      accessToken = await getValidAccessToken(conn)
    } catch (err) {
      if (err instanceof GmailReconnectError) result.needsReconnectEmails.push(err.googleEmail)
      continue
    }
    result.mailboxesScanned.push(conn.googleEmail)

    const messageIds = await listMessageIds(accessToken, query)
    await mapWithConcurrency(messageIds, MESSAGE_FETCH_CONCURRENCY, async (messageId) => {
      const res = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}?format=full`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      )
      if (!res.ok) return
      result.emailsRead++
      const email = toRawEmail((await res.json()) as GmailFullMessage, accessToken)
      const provider = selected.find((p) => p.senders.some((s) => email.from.toLowerCase().includes(s)))
      let order: ParsedOrder | null = null
      try {
        order = provider ? await provider.parse(email) : null
      } catch (err) {
        console.warn(`Enrichment: ${provider?.id} could not read message ${messageId}:`, err)
      }
      if (!order) {
        result.emailsSkipped++
        return
      }
      // The same order can reach two inboxes; keep one
      const key = `${order.provider}:${order.externalOrderId}`
      if (!orders.has(key)) orders.set(key, order)
    })
  }
  result.ordersFound = orders.size
  if (orders.size === 0) return result

  // 2. Drop orders already attached; keep ones stored earlier without a transaction
  const found = Array.from(orders.values())
  const existing = await db.query.transactionEnrichments.findMany({
    where: and(
      eq(transactionEnrichments.householdId, householdId),
      inArray(transactionEnrichments.externalOrderId, found.map((o) => o.externalOrderId))
    ),
    columns: { id: true, provider: true, externalOrderId: true, transactionId: true },
  })
  const existingByKey = new Map(existing.map((e) => [`${e.provider}:${e.externalOrderId}`, e]))
  const pending = found.filter((o) => {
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
  const confidenceByOrder = new Map(matches.map((m) => [m.order, m]))

  for (const order of pending) {
    const match = confidenceByOrder.get(order)
    const stored = existingByKey.get(`${order.provider}:${order.externalOrderId}`)
    const values = {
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
      gmailMessageId: order.sourceMessageId,
    }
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
        await db.insert(transactionEnrichments).values(values).onConflictDoNothing()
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
  result.unmatched = unmatched.length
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
