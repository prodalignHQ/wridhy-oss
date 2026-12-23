import {
  db,
  assets,
  households,
  netWorthSnapshots,
  owners,
} from '@wridhy/db'
import { and, asc, eq, isNull, or } from 'drizzle-orm'
import {
  categoryForTag,
  findHoldingsConflict,
  getHoldingsProvider,
  guessFundTag,
  listHoldingsProviders,
  matchHoldings,
  visibleSettings,
  type HoldingAssetClass,
  type HoldingsMail,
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
  saveCredentials,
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

type MailQuery = Parameters<HoldingsMail['findPdfs']>[0]

/** The newest PDFs in one mailbox: from the sender, subject starting as asked, with an attachment. */
async function findStatements(
  query: MailQuery,
  accessToken: string,
  mailbox: string,
  ownerId: string | null
): Promise<FoundStatement[]> {
  const { sender, subjectPrefix, limit, after } = query
  // Gmail's subject: is word-based, not "starts with"; the exact prefix is checked below
  const search = [`from:${sender}`, `subject:(${subjectPrefix.replace(/[()"]/g, ' ')})`, 'has:attachment', after ? `after:${gmailDate(after)}` : '']
    .filter(Boolean)
    .join(' ')

  const url = new URL('https://gmail.googleapis.com/gmail/v1/users/me/messages')
  url.searchParams.set('q', search)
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

/** What a synced holding is stored as in an asset's `metadata`: the keys its Net Worth table reads. */
function holdingMetadata(h: ParsedHolding, providerId: string, asOf: Date) {
  const common = {
    isin: h.isin,
    ...(h.schemeCode ? { schemeCode: h.schemeCode } : {}),
    ...(h.account ? { account: h.account } : {}),
    source: providerId,
    asOf: localDay(asOf),
  }
  if (h.assetClass === 'stock') {
    return {
      ...common,
      quantity: h.units,
      ltp: h.nav,
      ...(h.invested !== null ? { investedAmount: h.invested, averageBuyPrice: h.units > 0 ? Math.round((h.invested / h.units) * 100) / 100 : 0 } : {}),
    }
  }
  return {
    ...common,
    ...(h.folio ? { folioNumber: h.folio } : {}),
    units: h.units,
    nav: h.nav,
    ...(h.invested !== null ? { investedAmount: h.invested } : {}),
  }
}

/** What a holding that matches no row is added as. Funds are tagged and categorised from their name; shares are equity. */
function newAssetFields(h: ParsedHolding) {
  if (h.assetClass === 'stock') return { equityDebtTag: 'equity' as const, extra: {} }
  const tag = guessFundTag(h.name)
  return { equityDebtTag: tag, extra: { category: categoryForTag(tag) } }
}

export interface ApplyResult {
  created: number
  updated: number
  unchanged: number
  /** Rows in Net Worth that the source does not list, left as they are */
  notInStatement: string[]
  /** What each holding did, for the result screen */
  changes: Array<{ name: string; action: 'created' | 'updated' | 'unchanged'; value: number; previousValue: number | null }>
}

/**
 * Makes the household's rows of one asset class agree with a statement: updates the row each
 * holding matches, adds one for each that matches none. Nothing is deleted: a row the statement
 * does not list (sold, or held somewhere it does not cover) is reported, not removed. For a broker
 * account only the rows an earlier sync of that source wrote are reported: the rest are held elsewhere.
 */
export async function applyToAssets(params: {
  householdId: string
  userId: string
  ownerId: string
  isDefaultOwner: boolean
  providerId: string
  assetClass: HoldingAssetClass
  statement: HoldingsStatement
}): Promise<ApplyResult> {
  const { householdId, userId, ownerId, isDefaultOwner, providerId, assetClass, statement } = params
  const existing = await db.query.assets.findMany({
    where: and(
      eq(assets.householdId, householdId),
      eq(assets.type, assetClass),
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
        const fresh = newAssetFields(holding)
        await tx.insert(assets).values({
          householdId,
          userId,
          ownerId,
          name: holding.name,
          type: assetClass,
          value: money(holding.value),
          currency: 'INR',
          equityDebtTag: fresh.equityDebtTag,
          metadata: { ...metadata, ...fresh.extra },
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

  const ofThisSource = (a: (typeof existing)[number]) =>
    getHoldingsProvider(providerId)?.coverage !== 'account' || (a.metadata as Record<string, unknown> | null)?.['source'] === providerId
  result.notInStatement = existing.filter((a) => !touched.has(a.id) && ofThisSource(a)).map((a) => a.name)
  return result
}

/**
 * Backfill: puts a statement's values into the net worth snapshots near its date. Only
 * snapshots that already exist are changed (a snapshot made from a statement alone would show
 * a net worth with everything else missing), and only their rows of this asset class. A snapshot
 * takes the statement closest to its own date, within `maxDays`.
 */
export async function backfillSnapshots(params: {
  householdId: string
  ownerId: string
  isDefaultOwner: boolean
  providerId: string
  assetClass: HoldingAssetClass
  statements: HoldingsStatement[]
  maxDays: number
}): Promise<number> {
  const { householdId, ownerId, isDefaultOwner, providerId, assetClass, statements, maxDays } = params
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
    const mfRows = rows.map((r, i) => ({ id: String(i), name: String(r['name']), metadata: (r['metadata'] ?? {}) as Record<string, unknown>, r })).filter((x) => x.r['type'] === assetClass)
    const matches = matchHoldings(best.holdings, mfRows)
    const next = rows.slice()
    for (const { holding, existing: hit } of matches) {
      const metadata = holdingMetadata(holding, providerId, best.asOf)
      if (hit) {
        const i = Number(hit.id)
        next[i] = { ...next[i], value: holding.value, metadata: { ...(next[i]!['metadata'] ?? {}), ...metadata } }
      } else {
        const fresh = newAssetFields(holding)
        next.push({
          name: holding.name,
          type: assetClass,
          value: holding.value,
          metadata: { ...metadata, ...fresh.extra },
          equityDebtTag: resolveAssetTag(assetClass, {}, fresh.equityDebtTag),
          liquidity: resolveAssetLiquidity(assetClass, null),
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
 * What a source needs (a PAN that opens a person's statement, a person's own broker keys) is
 * personal, and a household can hold several people's. So it is stored per member (owner), under
 * the key `<source id>:<owner id>` in `integration_credentials`, which is already one encrypted
 * row per household and key.
 */
export const credentialKey = (providerId: string, ownerId: string) => `${providerId}:${ownerId}`

export interface Actor {
  /** The household member making the request, and their own person */
  memberOwnerId: string
  householdRole: 'admin' | 'member'
}

/**
 * Whose holdings a requester may set up and sync: their own, and (for an admin) the family
 * profiles nobody logs in as. Everyone else gives their own credentials and consent by logging in.
 */
export function mayActFor(actor: Actor, owner: { id: string; linkedUserId: string | null }) {
  return owner.id === actor.memberOwnerId || (actor.householdRole === 'admin' && owner.linkedUserId === null)
}

/** Whose PAN is on file for a source, and whether it still opens statements. Holds no values. */
export async function listOwnerConnections(householdId: string, providerId: string, actor: Actor) {
  const provider = getHoldingsProvider(providerId)
  const [ownerRows, stored] = await Promise.all([
    db.query.owners.findMany({ where: eq(owners.householdId, householdId), orderBy: [asc(owners.createdAt)] }),
    listCredentialStatuses(householdId),
  ])
  return Promise.all(ownerRows.map(async (o) => {
    const cred = stored.get(credentialKey(providerId, o.id))
    const canEdit = mayActFor(actor, o)
    // Only the person's non-secret settings go back, and only to someone who may change them
    const settings =
      provider && cred && canEdit
        ? visibleSettings(provider, (await loadCredentials(householdId, credentialKey(providerId, o.id)))?.values ?? {})
        : {}
    return {
      ownerId: o.id,
      ownerName: o.name,
      isMe: o.id === actor.memberOwnerId,
      /** Whether the requester may add or remove this person's PAN, and sync for them */
      canEdit,
      connected: Boolean(cred),
      /** The non-secret fields they filled in, to pre-fill the form. Saved secrets are never here */
      settings,
      status: cred?.status ?? null,
      lastSyncedAt: cred?.lastSyncedAt ?? null,
    }
  }))
}

/** The owner must belong to the household: a key made from someone else's owner id is refused. */
export async function requireHouseholdOwner(householdId: string, ownerId: string) {
  const owner = await db.query.owners.findFirst({ where: and(eq(owners.id, ownerId), eq(owners.householdId, householdId)) })
  if (!owner) throw new HoldingsError('NO_OWNER', 'That person is not in this household.')
  return owner
}

// ─── Sync ────────────────────────────────────────────────────────────────────

export interface SyncParams extends Requester {
  providerId: string
  /** The requester's own member, used when the mailbox is not assigned to anyone */
  memberOwnerId: string
  householdRole: 'admin' | 'member'
  /** Also correct past net worth snapshots. Opt-in; how far back is the provider's say */
  backfill?: boolean | undefined
  /** Sync only this person. With `loginResult`, the person whose login it is */
  ownerId?: string | undefined
  /** What the provider's login step returned, for providers that have one */
  loginResult?: string | undefined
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
  /** People who have to complete the provider's login before they can be synced */
  loginRequired: Array<{ ownerId: string; name: string }>
  /** Who was synced, one entry per member whose holdings were read */
  owners: Array<{ ownerId: string; name: string; asOf: string; created: number; updated: number; unchanged: number }>
  problems: string[]
}

/** A source that does not answer in this long is treated as failed */
const SOURCE_TIMEOUT_MS = 20_000
const timedFetch: typeof fetch = (input, init) => fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(SOURCE_TIMEOUT_MS) })

/** Where a person signs in for a provider that needs it, built from the credentials they saved. */
export async function getLoginUrl(params: { householdId: string; providerId: string; ownerId: string }): Promise<string> {
  const provider = getHoldingsProvider(params.providerId)
  if (!provider?.login) throw new HoldingsError('UNKNOWN_SOURCE', 'That source has no login.')
  const cred = await loadCredentials(params.householdId, credentialKey(provider.id, params.ownerId))
  if (!cred || cred.status === 'invalid') throw new HoldingsError('NO_CREDENTIALS', `Save the ${provider.credentialsNoun} first.`)
  return provider.login.url(cred.values)
}

/**
 * Runs a provider for each person the requester may sync, and makes Net Worth agree with what
 * it reads. This knows no source by name: the provider says what it needs (`needsMailbox`),
 * reads what it reads, and reports what happened; this loads credentials, hands over a mailbox
 * and a timed `fetch`, keeps whatever credentials the provider asks to keep, applies the
 * holdings and, if asked, corrects past snapshots.
 *
 * Someone with no credentials on file and consent is skipped rather than stopping the others.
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
  // Only people the requester may act for, who have saved their credentials and said yes.
  // Someone else's mailbox may be shared, but their holdings are synced when they ask for it.
  for (const o of ownerRows.filter((o) => mayActFor(actor, o) && (!params.ownerId || o.id === params.ownerId))) {
    const c = await loadCredentials(householdId, credentialKey(providerId, o.id))
    if (c && (c.values['consentedAt'] || c.status === 'invalid')) creds.set(o.id, c)
  }
  if (creds.size === 0) throw new HoldingsError('NO_CREDENTIALS', `Add your ${provider.credentialsNoun} and consent in your Profile first.`)

  const result: SyncResult = {
    providerId,
    asOf: null,
    statementsRead: 0,
    mailboxesScanned: [],
    needsReconnectEmails: [],
    snapshotsBackfilled: 0,
    loginRequired: [],
    owners: [],
    problems: [],
    created: 0,
    updated: 0,
    unchanged: 0,
    notInStatement: [],
    changes: [],
  }

  // Mailboxes are opened once, whoever asks. Each mailbox belongs to a member, and what is
  // found in it is that member's; a mailbox nobody is assigned to is the requester's own.
  let findAll: ((q: MailQuery) => Promise<FoundStatement[]>) | null = null
  if (provider.needsMailbox) {
    const connections = (await getEligibleConnections({ userId, householdId })).filter((c) => !c.needsReconnect)
    if (connections.length === 0) throw new HoldingsError('NO_MAILBOX', 'Connect a Gmail account first.')
    const open: Array<{ email: string; token: string; ownerId: string }> = []
    for (const conn of connections) {
      try {
        open.push({
          email: conn.googleEmail,
          token: await getValidAccessToken(conn),
          ownerId: conn.ownerId && ownerById.has(conn.ownerId) ? conn.ownerId : memberOwnerId,
        })
        result.mailboxesScanned.push(conn.googleEmail)
      } catch (err) {
        if (err instanceof GmailReconnectError) result.needsReconnectEmails.push(err.googleEmail)
      }
    }
    const cache = new Map<string, Promise<FoundStatement[]>>()
    findAll = (q) => {
      const key = JSON.stringify([q.sender, q.subjectPrefix, q.limit, q.after?.toISOString() ?? null])
      let hit = cache.get(key)
      if (!hit) {
        hit = Promise.all(open.map((m) => findStatements(q, m.token, m.email, m.ownerId))).then((all) =>
          all.flat().sort((a, b) => b.receivedAt.getTime() - a.receivedAt.getTime())
        )
        cache.set(key, hit)
      }
      return hit
    }
  }
  const mailFor = (ownerId: string): HoldingsMail => ({
    findPdfs: async (q) => (findAll ? (await findAll(q)).filter((f) => f.ownerId === ownerId).slice(0, q.limit) : []),
  })

  const many = creds.size > 1
  for (const [ownerId, cred] of creds) {
    const owner = ownerById.get(ownerId)!
    if (cred.status === 'invalid') {
      result.problems.push(`The ${provider.credentialsNoun} saved for ${owner.name} no longer work. Enter them again in their Profile.`)
      continue
    }

    let out
    try {
      out = await provider.sync({
        owner: { id: ownerId, name: owner.name },
        credentials: cred.values,
        backfill: Boolean(params.backfill),
        loginResult: params.ownerId === ownerId ? (params.loginResult ?? null) : null,
        fetch: timedFetch,
        mail: mailFor(ownerId),
      })
    } catch (err) {
      // The cause can quote a URL or a header: log it, tell the browser nothing
      console.warn(`Holdings: ${providerId} failed:`, err instanceof Error ? err.message : err)
      result.problems.push(`Could not sync ${provider.displayName} for ${owner.name}. Try again later.`)
      continue
    }

    result.problems.push(...out.problems)
    if (out.loginRequired) result.loginRequired.push({ ownerId, name: owner.name })
    if (out.credentials) {
      await saveCredentials({ householdId, userId, providerId: credentialKey(providerId, ownerId), values: out.credentials })
    }
    if (out.credentialsRefused) {
      await markCredentialsInvalid(cred.id)
      result.problems.push(`The ${provider.credentialsNoun} saved for ${owner.name} were refused. Enter them again in their Profile.`)
    }

    const statements = out.statements
    const latest = statements[0]
    if (!latest) continue
    const applied = await applyToAssets({
      householdId,
      userId,
      ownerId,
      isDefaultOwner: owner.isDefault,
      providerId,
      assetClass: provider.assetClass,
      statement: latest,
    })
    result.statementsRead += statements.length
    result.created += applied.created
    result.updated += applied.updated
    result.unchanged += applied.unchanged
    // With several people, say whose it is
    const label = (n: string) => (many ? `${n} (${owner.name})` : n)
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
        assetClass: provider.assetClass,
        statements,
        maxDays: provider.backfillMaxDays,
      })
    }
    await markCredentialsSynced(cred.id)
  }

  return result
}

export { listHoldingsProviders }
