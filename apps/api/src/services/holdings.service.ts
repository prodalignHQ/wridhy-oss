import {
  db,
  assets,
  households,
  netWorthSnapshots,
  owners,
} from '@wridhy/db'
import { and, asc, eq, isNull, or } from 'drizzle-orm'
import {
  HoldingsParseError,
  HoldingsPasswordError,
  categoryForTag,
  findHoldingsConflict,
  getHoldingsProvider,
  guessFundTag,
  listHoldingsProviders,
  matchHoldings,
  type HoldingsProvider,
  type HoldingsStatement,
  type ParsedHolding,
} from '@wridhy/holdings'
import { resolveAssetLiquidity, resolveAssetTag } from '@wridhy/utils'
import {
  GmailReconnectError,
  getEligibleConnections,
  getValidAccessToken,
  type GmailMessagePart,
  type Requester,
} from './gmail.service.js'
import {
  listCredentialStatuses,
  loadCredentials,
  markCredentialsInvalid,
  markCredentialsSynced,
} from './integration-credentials.service.js'

export class HoldingsError extends Error {
  readonly code:
    | 'UNKNOWN_SOURCE'
    | 'SOURCE_CONFLICT'
    | 'NOT_ENABLED'
    | 'NO_CREDENTIALS'
    | 'NO_MAILBOX'
    | 'NO_OWNER'
  constructor(code: HoldingsError['code'], message: string) {
    super(message)
    this.name = 'HoldingsError'
    this.code = code
  }
}

// ─── Opt-in ──────────────────────────────────────────────────────────────────

export async function getEnabledSourceIds(householdId: string): Promise<string[]> {
  const row = await db.query.households.findFirst({
    where: eq(households.id, householdId),
    columns: { holdingsSources: true },
  })
  return (row?.holdingsSources ?? []).filter((id) => getHoldingsProvider(id))
}

/**
 * Replaces the household's list. Refuses a list in which two sources would report the same
 * holdings (see `findHoldingsConflict`), so a household never has to untangle double counting.
 */
export async function setEnabledSourceIds(householdId: string, ids: string[]): Promise<string[]> {
  const unknown = ids.filter((id) => !getHoldingsProvider(id))
  if (unknown.length > 0) throw new HoldingsError('UNKNOWN_SOURCE', `Unknown source: ${unknown.join(', ')}`)
  const unique = Array.from(new Set(ids))
  const conflict = findHoldingsConflict(unique)
  if (conflict) throw new HoldingsError('SOURCE_CONFLICT', conflict.message)
  await db.update(households).set({ holdingsSources: unique, updatedAt: new Date() }).where(eq(households.id, householdId))
  return unique
}

// ─── Reading the mailbox ─────────────────────────────────────────────────────

interface GmailMessage {
  id: string
  internalDate?: string
  payload?: GmailMessagePart & { headers?: Array<{ name: string; value: string }> }
}

function findPdfAttachment(part: GmailMessagePart | undefined): { attachmentId: string } | null {
  if (!part) return null
  if (part.filename?.toLowerCase().endsWith('.pdf') && part.body?.attachmentId) {
    return { attachmentId: part.body.attachmentId }
  }
  for (const child of part.parts ?? []) {
    const found = findPdfAttachment(child)
    if (found) return found
  }
  return null
}

const gmailDate = (d: Date) =>
  `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${String(d.getUTCDate()).padStart(2, '0')}`

interface FoundStatement {
  messageId: string
  receivedAt: Date
  mailbox: string
  /** The household member whose mailbox it came from */
  ownerId: string | null
  load: () => Promise<Uint8Array>
}

/** The newest statements of a provider in one mailbox: from its sender, subject starting as declared, with a PDF. */
async function findStatements(
  provider: HoldingsProvider,
  accessToken: string,
  mailbox: string,
  ownerId: string | null,
  limit: number,
  after: Date | null
): Promise<FoundStatement[]> {
  const { sender, subjectPrefix } = provider.source
  // Gmail's subject: is word-based, not "starts with"; the exact prefix is checked below
  const query = [`from:${sender}`, `subject:(${subjectPrefix.replace(/[()"]/g, ' ')})`, 'has:attachment', after ? `after:${gmailDate(after)}` : '']
    .filter(Boolean)
    .join(' ')

  const url = new URL('https://gmail.googleapis.com/gmail/v1/users/me/messages')
  url.searchParams.set('q', query)
  url.searchParams.set('maxResults', String(Math.min(100, limit * 3)))
  const listRes = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } })
  if (!listRes.ok) return []
  const ids = ((await listRes.json()) as { messages?: Array<{ id: string }> }).messages ?? []

  const found: FoundStatement[] = []
  for (const { id } of ids) {
    if (found.length >= limit) break
    const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=full`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    if (!res.ok) continue
    const msg = (await res.json()) as GmailMessage
    const header = (name: string) =>
      msg.payload?.headers?.find((h) => h.name.toLowerCase() === name)?.value ?? ''
    // Anyone can put the sender's name in a display name: only the address counts
    const fromAddress = (/<([^>]+)>/.exec(header('from'))?.[1] ?? header('from')).trim().toLowerCase()
    if (fromAddress !== sender.toLowerCase()) continue
    if (!header('subject').trim().toLowerCase().startsWith(subjectPrefix.toLowerCase())) continue
    const pdf = findPdfAttachment(msg.payload)
    if (!pdf) continue
    found.push({
      messageId: id,
      receivedAt: msg.internalDate ? new Date(Number(msg.internalDate)) : new Date(),
      mailbox,
      ownerId,
      load: async () => {
        const r = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}/attachments/${pdf.attachmentId}`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        })
        if (!r.ok) throw new Error(`Failed to download the statement (${r.status})`)
        const json = (await r.json()) as { data?: string }
        return new Uint8Array(Buffer.from(json.data ?? '', 'base64url'))
      },
    })
  }
  return found
}

// ─── Writing Net Worth ───────────────────────────────────────────────────────

const money = (n: number) => n.toFixed(2)
/** `YYYY-MM-DD` of a date in local time, which is how statement dates are held */
const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

/** What a synced holding is stored as in an asset's `metadata`. */
function holdingMetadata(h: ParsedHolding, providerId: string, asOf: Date) {
  return {
    isin: h.isin,
    ...(h.folio ? { folioNumber: h.folio } : {}),
    ...(h.schemeCode ? { schemeCode: h.schemeCode } : {}),
    ...(h.account ? { account: h.account } : {}),
    units: h.units,
    nav: h.nav,
    ...(h.invested !== null ? { investedAmount: h.invested } : {}),
    source: providerId,
    asOf: localDay(asOf),
  }
}

export interface ApplyResult {
  created: number
  updated: number
  unchanged: number
  /** Funds in Net Worth that the statement does not list, left as they are */
  notInStatement: string[]
  /** What each holding did, for the result screen */
  changes: Array<{ name: string; action: 'created' | 'updated' | 'unchanged'; value: number; previousValue: number | null }>
}

/**
 * Makes the household's mutual fund rows agree with a statement: updates the row each fund
 * matches, adds one for each fund that matches none. Nothing is deleted: a fund missing from
 * the statement (sold, or held somewhere the statement does not cover) is reported, not removed.
 */
export async function applyToAssets(params: {
  householdId: string
  userId: string
  ownerId: string
  isDefaultOwner: boolean
  providerId: string
  statement: HoldingsStatement
}): Promise<ApplyResult> {
  const { householdId, userId, ownerId, isDefaultOwner, providerId, statement } = params
  const existing = await db.query.assets.findMany({
    where: and(
      eq(assets.householdId, householdId),
      eq(assets.type, 'mutual_fund'),
      // Rows with no owner belong to the default owner, as everywhere in Net Worth
      isDefaultOwner ? or(eq(assets.ownerId, ownerId), isNull(assets.ownerId)) : eq(assets.ownerId, ownerId)
    ),
    orderBy: [asc(assets.createdAt)],
  })

  const matches = matchHoldings(
    statement.holdings,
    existing.map((a) => ({ id: a.id, name: a.name, metadata: (a.metadata ?? {}) as Record<string, unknown>, row: a }))
  )

  const result: ApplyResult = { created: 0, updated: 0, unchanged: 0, notInStatement: [], changes: [] }
  const touched = new Set<string>()

  await db.transaction(async (tx) => {
    for (const { holding, existing: hit } of matches) {
      const metadata = holdingMetadata(holding, providerId, statement.asOf)
      if (!hit) {
        const tag = guessFundTag(holding.name)
        await tx.insert(assets).values({
          householdId,
          userId,
          ownerId,
          name: holding.name,
          type: 'mutual_fund',
          value: money(holding.value),
          currency: 'INR',
          equityDebtTag: tag,
          metadata: { ...metadata, category: categoryForTag(tag) },
          valuationDate: statement.asOf,
        })
        result.created++
        result.changes.push({ name: holding.name, action: 'created', value: holding.value, previousValue: null })
        continue
      }
      touched.add(hit.id)
      const previousValue = parseFloat(hit.row.value as string)
      const previous = (hit.row.metadata ?? {}) as Record<string, unknown>
      const next: Record<string, unknown> = { ...previous, ...metadata }
      // The statement says nothing about the amount invested: keep what was typed in
      if (holding.invested === null && previous['investedAmount'] !== undefined) next['investedAmount'] = previous['investedAmount']
      const unchanged =
        Math.abs(previousValue - holding.value) < 0.005 &&
        JSON.stringify(Object.entries(previous).sort()) === JSON.stringify(Object.entries(next).sort())
      if (unchanged) {
        result.unchanged++
        result.changes.push({ name: hit.row.name, action: 'unchanged', value: holding.value, previousValue })
        continue
      }
      // The household's own name, tag and liquidity stay: only what the statement knows changes
      await tx
        .update(assets)
        .set({ value: money(holding.value), metadata: next, valuationDate: statement.asOf, updatedAt: new Date() })
        .where(and(eq(assets.id, hit.id), eq(assets.householdId, householdId)))
      result.updated++
      result.changes.push({ name: hit.row.name, action: 'updated', value: holding.value, previousValue })
    }
  })

  result.notInStatement = existing.filter((a) => !touched.has(a.id)).map((a) => a.name)
  return result
}

/**
 * Backfill: puts a past statement's values into the net worth snapshots near its date. Only
 * snapshots that already exist are changed (a snapshot made from a statement alone would show
 * a net worth with everything else missing), and only their mutual fund rows. A snapshot takes
 * the statement closest to its own date, within `maxDays`.
 */
export async function backfillSnapshots(params: {
  householdId: string
  ownerId: string
  isDefaultOwner: boolean
  providerId: string
  statements: HoldingsStatement[]
  maxDays: number
}): Promise<number> {
  const { householdId, ownerId, isDefaultOwner, providerId, statements, maxDays } = params
  if (statements.length === 0) return 0
  const snapshots = await db.query.netWorthSnapshots.findMany({
    where: and(
      eq(netWorthSnapshots.householdId, householdId),
      isDefaultOwner ? or(eq(netWorthSnapshots.ownerId, ownerId), isNull(netWorthSnapshots.ownerId)) : eq(netWorthSnapshots.ownerId, ownerId)
    ),
  })

  let changed = 0
  for (const snap of snapshots) {
    let best: HoldingsStatement | null = null
    let bestDays = Infinity
    for (const st of statements) {
      const days = Math.abs(snap.snapshotDate.getTime() - st.asOf.getTime()) / 86_400_000
      if (days < bestDays) {
        best = st
        bestDays = days
      }
    }
    if (!best || bestDays > maxDays) continue

    const rows = (snap.assetBreakdown ?? []) as Array<Record<string, any>>
    const mfRows = rows.map((r, i) => ({ id: String(i), name: String(r['name']), metadata: (r['metadata'] ?? {}) as Record<string, unknown>, r })).filter((x) => x.r['type'] === 'mutual_fund')
    const matches = matchHoldings(best.holdings, mfRows)
    const next = rows.slice()
    for (const { holding, existing: hit } of matches) {
      const metadata = holdingMetadata(holding, providerId, best.asOf)
      if (hit) {
        const i = Number(hit.id)
        next[i] = { ...next[i], value: holding.value, metadata: { ...(next[i]!['metadata'] ?? {}), ...metadata } }
      } else {
        const tag = guessFundTag(holding.name)
        next.push({
          name: holding.name,
          type: 'mutual_fund',
          value: holding.value,
          metadata: { ...metadata, category: categoryForTag(tag) },
          equityDebtTag: resolveAssetTag('mutual_fund', {}, tag),
          liquidity: resolveAssetLiquidity('mutual_fund', null),
        })
      }
    }
    const totalAssets = next.reduce((s, r) => s + Number(r['value'] ?? 0), 0)
    if (Math.abs(totalAssets - parseFloat(snap.totalAssets as string)) < 0.005 && JSON.stringify(next) === JSON.stringify(rows)) continue
    await db
      .update(netWorthSnapshots)
      .set({
        assetBreakdown: next as any,
        totalAssets: money(totalAssets),
        netWorth: money(totalAssets - parseFloat(snap.totalLiabilities as string)),
      })
      .where(and(eq(netWorthSnapshots.id, snap.id), eq(netWorthSnapshots.householdId, householdId)))
    changed++
  }
  return changed
}

// ─── Credentials, one set per household member ───────────────────────────────

/**
 * A statement is locked with the PAN of the person it is for, and a household can hold several
 * people's. So the PAN is stored per member (owner), under the key `<source id>:<owner id>` in
 * `integration_credentials`, which is already one encrypted row per household and key.
 */
export const credentialKey = (providerId: string, ownerId: string) => `${providerId}:${ownerId}`

export interface Actor {
  /** The household member making the request, and their own person */
  memberOwnerId: string
  householdRole: 'admin' | 'member'
}

/**
 * Whose holdings a requester may set up and sync: their own, and (for an admin) the family
 * profiles nobody logs in as. Everyone else gives their own PAN and consent by logging in.
 */
export function mayActFor(actor: Actor, owner: { id: string; linkedUserId: string | null }) {
  return owner.id === actor.memberOwnerId || (actor.householdRole === 'admin' && owner.linkedUserId === null)
}

/** Whose PAN is on file for a source, and whether it still opens statements. Holds no values. */
export async function listOwnerConnections(householdId: string, providerId: string, actor: Actor) {
  const [ownerRows, stored] = await Promise.all([
    db.query.owners.findMany({ where: eq(owners.householdId, householdId), orderBy: [asc(owners.createdAt)] }),
    listCredentialStatuses(householdId),
  ])
  return ownerRows.map((o) => {
    const cred = stored.get(credentialKey(providerId, o.id))
    return {
      ownerId: o.id,
      ownerName: o.name,
      isMe: o.id === actor.memberOwnerId,
      /** Whether the requester may add or remove this person's PAN, and sync for them */
      canEdit: mayActFor(actor, o),
      connected: Boolean(cred),
      status: cred?.status ?? null,
      lastSyncedAt: cred?.lastSyncedAt ?? null,
    }
  })
}

/** The owner must belong to the household: a key made from someone else's owner id is refused. */
export async function requireHouseholdOwner(householdId: string, ownerId: string) {
  const owner = await db.query.owners.findFirst({ where: and(eq(owners.id, ownerId), eq(owners.householdId, householdId)) })
  if (!owner) throw new HoldingsError('NO_OWNER', 'That person is not in this household.')
  return owner
}

// ─── Sync ────────────────────────────────────────────────────────────────────

/** Months of past statements read when backfilling */
export const BACKFILL_MONTHS = 12

export interface SyncParams extends Requester {
  providerId: string
  /** The requester's own member, used when the mailbox is not assigned to anyone */
  memberOwnerId: string
  householdRole: 'admin' | 'member'
  /** Also correct past net worth snapshots from older statements. Opt-in */
  backfill?: boolean | undefined
}

export interface SyncResult extends ApplyResult {
  providerId: string
  /** The newest date any statement is as of */
  asOf: string | null
  statementsRead: number
  mailboxesScanned: string[]
  needsReconnectEmails: string[]
  /** Past snapshots corrected, when backfill was asked for */
  snapshotsBackfilled: number
  /** Who was synced, one entry per member whose statement was read */
  owners: Array<{ ownerId: string; name: string; asOf: string; created: number; updated: number; unchanged: number }>
  problems: string[]
}

/**
 * One click: finds the newest statement in each reachable mailbox, opens it with the PAN of the
 * member that mailbox belongs to, and makes that member's rows in Net Worth agree with it. With
 * `backfill`, also reads up to a year of older statements and corrects the snapshots they fall near.
 *
 * A member without a PAN on file is skipped, and says so, rather than stopping the others.
 */
export async function syncHoldings(params: SyncParams): Promise<SyncResult> {
  const { userId, householdId, providerId, memberOwnerId } = params
  const actor: Actor = { memberOwnerId, householdRole: params.householdRole }
  const provider = getHoldingsProvider(providerId)
  if (!provider) throw new HoldingsError('UNKNOWN_SOURCE', 'Unknown source.')
  if (!(await getEnabledSourceIds(householdId)).includes(providerId)) {
    throw new HoldingsError('NOT_ENABLED', `Turn on ${provider.displayName} first.`)
  }

  const ownerRows = await db.query.owners.findMany({ where: eq(owners.householdId, householdId) })
  const ownerById = new Map(ownerRows.map((o) => [o.id, o]))
  const creds = new Map<string, NonNullable<Awaited<ReturnType<typeof loadCredentials>>>>()
  // Only people the requester may act for, who have given their PAN and said yes. Someone
  // else's mailbox may be shared, but their holdings are synced when they ask for it.
  for (const o of ownerRows.filter((o) => mayActFor(actor, o))) {
    const c = await loadCredentials(householdId, credentialKey(providerId, o.id))
    if (c && (c.values['consentedAt'] || c.status === 'invalid')) creds.set(o.id, c)
  }
  if (creds.size === 0) throw new HoldingsError('NO_CREDENTIALS', 'Add your PAN and consent in your Profile first.')

  const connections = (await getEligibleConnections({ userId, householdId })).filter((c) => !c.needsReconnect)
  if (connections.length === 0) throw new HoldingsError('NO_MAILBOX', 'Connect a Gmail account first.')

  const result: SyncResult = {
    providerId,
    asOf: null,
    statementsRead: 0,
    mailboxesScanned: [],
    needsReconnectEmails: [],
    snapshotsBackfilled: 0,
    owners: [],
    problems: [],
    created: 0,
    updated: 0,
    unchanged: 0,
    notInStatement: [],
    changes: [],
  }

  const limit = params.backfill ? BACKFILL_MONTHS + 1 : 1
  const after = params.backfill ? new Date(Date.now() - (BACKFILL_MONTHS + 2) * 31 * 86_400_000) : null

  const candidates: FoundStatement[] = []
  for (const conn of connections) {
    let token: string
    try {
      token = await getValidAccessToken(conn)
    } catch (err) {
      if (err instanceof GmailReconnectError) result.needsReconnectEmails.push(err.googleEmail)
      continue
    }
    result.mailboxesScanned.push(conn.googleEmail)
    // A mailbox nobody is assigned to is the requester's own
    const ownerId = conn.ownerId && ownerById.has(conn.ownerId) ? conn.ownerId : memberOwnerId
    candidates.push(...(await findStatements(provider, token, conn.googleEmail, ownerId, limit, after)))
  }
  candidates.sort((a, b) => b.receivedAt.getTime() - a.receivedAt.getTime())

  // Open them newest first, each with its own member's PAN. A statement the PAN does not open
  // is skipped (and said so); only a member whose every statement was refused has the PAN
  // marked as wrong.
  const openedBy = new Map<string, HoldingsStatement[]>()
  const tried = new Map<string, { attempts: number; refused: number }>()
  const reported = new Set<string>()
  for (const found of candidates) {
    const ownerId = found.ownerId!
    const name = ownerById.get(ownerId)?.name ?? 'someone'
    const cred = creds.get(ownerId)
    // Not someone the requester acts for, or no consent on file: leave it alone, silently
    if (!cred) continue
    if (cred.status === 'invalid') {
      if (!reported.has(ownerId)) {
        reported.add(ownerId)
        result.problems.push(`The PAN saved for ${name} was refused. Enter it again in their Profile.`)
      }
      continue
    }
    const opened = openedBy.get(ownerId) ?? []
    if (opened.length >= limit) continue
    const t = tried.get(ownerId) ?? { attempts: 0, refused: 0 }
    tried.set(ownerId, t)
    t.attempts++
    try {
      const statement = await provider.parse(await found.load(), cred.values)
      if (opened.some((o) => sameDay(o.asOf, statement.asOf))) continue
      openedBy.set(ownerId, [...opened, statement])
    } catch (err) {
      if (err instanceof HoldingsPasswordError) {
        t.refused++
        result.problems.push(`A statement in ${found.mailbox} did not open with the PAN saved for ${name}.`)
      } else if (err instanceof HoldingsParseError) {
        result.problems.push(`A statement in ${found.mailbox} could not be read: ${err.message}`)
      } else {
        throw err
      }
    }
  }
  for (const [ownerId, t] of tried) {
    if (t.attempts > 0 && t.refused === t.attempts && !openedBy.has(ownerId)) await markCredentialsInvalid(creds.get(ownerId)!.id)
  }

  if (candidates.length === 0) {
    result.problems.push(`No email from ${provider.source.sender} with a subject starting “${provider.source.subjectPrefix}” was found.`)
  }

  for (const [ownerId, statements] of openedBy) {
    const owner = ownerById.get(ownerId)!
    const latest = statements[0]!
    const applied = await applyToAssets({
      householdId,
      userId,
      ownerId,
      isDefaultOwner: owner.isDefault,
      providerId,
      statement: latest,
    })
    result.statementsRead += statements.length
    result.created += applied.created
    result.updated += applied.updated
    result.unchanged += applied.unchanged
    // With several people, say whose fund it is
    const label = (n: string) => (openedBy.size > 1 ? `${n} (${owner.name})` : n)
    result.changes.push(...applied.changes.map((c) => ({ ...c, name: label(c.name) })))
    result.notInStatement.push(...applied.notInStatement.map(label))
    const asOf = localDay(latest.asOf)
    if (!result.asOf || asOf > result.asOf) result.asOf = asOf
    result.owners.push({ ownerId, name: owner.name, asOf, created: applied.created, updated: applied.updated, unchanged: applied.unchanged })

    if (params.backfill) {
      result.snapshotsBackfilled += await backfillSnapshots({
        householdId,
        ownerId,
        isDefaultOwner: owner.isDefault,
        providerId,
        statements,
        maxDays: 16,
      })
    }
    await markCredentialsSynced(creds.get(ownerId)!.id)
  }

  return result
}

export { listHoldingsProviders }
