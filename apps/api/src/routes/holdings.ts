import { Hono } from 'hono'
import { z } from 'zod'
import { zValidator } from '@hono/zod-validator'
import { checkChoices, getHoldingsProvider, listHoldingsProviders, setupFields } from '@wridhy/holdings'
import { authMiddleware, type AuthVariables } from '../middleware/auth.js'
import {
  HoldingsError,
  credentialKey,
  getLoginUrl,
  getEnabledSourceIds,
  listOwnerConnections,
  mayActFor,
  requireHouseholdOwner,
  setEnabledSourceIds,
  syncHoldings,
} from '../services/holdings.service.js'
import { GmailReconnectError } from '../services/gmail.service.js'
import {
  CredentialsError,
  deleteCredentials,
  loadCredentials,
  saveCredentials,
  validateCredentialValues,
} from '../services/integration-credentials.service.js'

export const holdingsRoute = new Hono<{ Variables: AuthVariables }>()

holdingsRoute.use('*', authMiddleware)

const fail = (code: string, message: string) => ({ success: false as const, error: { code, message } })

/**
 * The sources that can keep Net Worth up to date, and which ones this household turned on.
 * `credentials` lists what the household has to type in; whether it has, and whether it still
 * works, is in `connection`. Stored values are never returned.
 */
holdingsRoute.get('/sources', async (c) => {
  const householdId = c.get('householdId')
  const enabled = new Set(await getEnabledSourceIds(householdId))
  const actor = { memberOwnerId: c.get('memberOwnerId'), householdRole: c.get('householdRole') }
  const sources = await Promise.all(
    listHoldingsProviders().map(async (p) => ({
      ...p,
      enabled: enabled.has(p.id),
      // One entry per household member: whether their credentials are on file, and whether they still work
      owners: await listOwnerConnections(householdId, p.id, actor),
    }))
  )
  return c.json({ success: true, data: { sources, myOwnerId: c.get('memberOwnerId') } })
})

const setSourcesSchema = z.object({ enabled: z.array(z.string().min(1)).max(50) })

/** Opt in or out. Refused when two of the sources would count the same holdings. */
holdingsRoute.put('/sources', zValidator('json', setSourcesSchema), async (c) => {
  if (c.get('householdRole') !== 'admin') {
    return c.json(fail('FORBIDDEN', 'Only a household admin can change connectors.'), 403)
  }
  try {
    const enabled = await setEnabledSourceIds(c.get('householdId'), c.req.valid('json').enabled)
    return c.json({ success: true, data: { enabled } })
  } catch (err) {
    if (err instanceof HoldingsError) return c.json(fail(err.code, err.message), err.code === 'SOURCE_CONFLICT' ? 409 : 400)
    throw err
  }
})

const credentialsSchema = z.object({
  ownerId: z.string().uuid(),
  values: z.record(z.string(), z.unknown()),
  /** The person has agreed to the source reading their holdings with these credentials */
  consent: z.literal(true, { errorMap: () => ({ message: 'Consent is required.' }) }),
})
const ownerQuery = z.object({ ownerId: z.string().uuid() })

/** Own credentials, or (for an admin) a family profile nobody logs in as. */
async function loadActableOwner(c: { get: (k: 'householdId' | 'householdRole' | 'memberOwnerId') => string }, ownerId: string) {
  const owner = await requireHouseholdOwner(c.get('householdId'), ownerId)
  const allowed = mayActFor({ memberOwnerId: c.get('memberOwnerId'), householdRole: c.get('householdRole') as 'admin' | 'member' }, owner)
  return allowed ? owner : null
}

/** Stores one person's credentials (a PAN, broker keys…), with the consent that comes with it. Replaces an earlier one. */
holdingsRoute.put('/sources/:id/credentials', zValidator('json', credentialsSchema), async (c) => {
  const { ownerId, values: input } = c.req.valid('json')
  const provider = getHoldingsProvider(c.req.param('id'))
  if (!provider) return c.json(fail('NOT_FOUND', 'Unknown source.'), 404)
  try {
    if (!(await loadActableOwner(c, ownerId))) {
      return c.json(fail('FORBIDDEN', 'Each person adds their own credentials, from their own Profile.'), 403)
    }
    const fields = setupFields(provider)
    // Editing: a blank field keeps what is saved (a secret is never shown back, so it cannot be re-sent).
    // Not when the saved values were refused: those must be typed again.
    const existing = await loadCredentials(c.get('householdId'), credentialKey(provider.id, ownerId))
    const kept = existing && existing.status !== 'invalid' ? existing.values : {}
    const merged: Record<string, unknown> = { ...input }
    for (const f of fields) {
      const typed = typeof input[f.key] === 'string' ? (input[f.key] as string).trim() : ''
      if (!typed && kept[f.key] !== undefined) merged[f.key] = kept[f.key]
      else if (!typed && f.default !== undefined) merged[f.key] = f.default
    }
    const values = validateCredentialValues(fields, merged)
    const choice = checkChoices(fields, values)
    if (choice) return c.json(fail('BAD_CREDENTIALS', choice), 400)
    const cleaned = provider.normalizeCredentials?.(values) ?? values
    const problem = provider.validateCredentials(cleaned)
    if (problem) return c.json(fail('BAD_CREDENTIALS', problem), 400)
    await saveCredentials({
      householdId: c.get('householdId'),
      userId: c.get('userId'),
      providerId: credentialKey(provider.id, ownerId),
      values: { ...cleaned, consentedAt: new Date().toISOString() },
    })
    return c.json({ success: true, data: { connected: true } })
  } catch (err) {
    if (err instanceof CredentialsError) return c.json(fail(err.code, err.message), 400)
    if (err instanceof HoldingsError) return c.json(fail(err.code, err.message), 400)
    throw err
  }
})

/** Withdraws consent: forgets the credentials. */
holdingsRoute.delete('/sources/:id/credentials', zValidator('query', ownerQuery), async (c) => {
  const { ownerId } = c.req.valid('query')
  const provider = getHoldingsProvider(c.req.param('id'))
  if (!provider) return c.json(fail('NOT_FOUND', 'Unknown source.'), 404)
  try {
    if (!(await loadActableOwner(c, ownerId))) {
      return c.json(fail('FORBIDDEN', 'Each person manages their own credentials, from their own Profile.'), 403)
    }
  } catch (err) {
    if (err instanceof HoldingsError) return c.json(fail(err.code, err.message), 400)
    throw err
  }
  await deleteCredentials(c.get('householdId'), credentialKey(provider.id, ownerId))
  return c.json({ success: true, data: { connected: false } })
})

const syncSchema = z
  .object({
    backfill: z.boolean().optional(),
    /** A broker source: whom to sync, and what their login returned */
    ownerId: z.string().uuid().optional(),
    loginResult: z.string().max(2000).optional(),
  })
  .refine((v) => !v.loginResult || v.ownerId, { message: 'Say whose login it is.', path: ['ownerId'] })

/** A broker source: the address where a person logs in, built from the keys they saved. */
holdingsRoute.get('/sources/:id/login-url', zValidator('query', ownerQuery), async (c) => {
  const { ownerId } = c.req.valid('query')
  try {
    if (!(await loadActableOwner(c, ownerId))) {
      return c.json(fail('FORBIDDEN', 'Each person logs in for themselves.'), 403)
    }
    const url = await getLoginUrl({ householdId: c.get('householdId'), providerId: c.req.param('id'), ownerId })
    return c.json({ success: true, data: { url } })
  } catch (err) {
    if (err instanceof HoldingsError) return c.json(fail(err.code, err.message), 400)
    throw err
  }
})

/** One click: read the newest statement, update Net Worth. `backfill` also corrects past snapshots. */
holdingsRoute.post('/sources/:id/sync', zValidator('json', syncSchema), async (c) => {
  try {
    const data = await syncHoldings({
      userId: c.get('userId'),
      householdId: c.get('householdId'),
      memberOwnerId: c.get('memberOwnerId'),
      householdRole: c.get('householdRole'),
      providerId: c.req.param('id'),
      backfill: c.req.valid('json').backfill,
      ownerId: c.req.valid('json').ownerId,
      loginResult: c.req.valid('json').loginResult,
    })
    return c.json({ success: true, data })
  } catch (err) {
    if (err instanceof HoldingsError) return c.json(fail(err.code, err.message), 400)
    if (err instanceof GmailReconnectError) return c.json(fail('GMAIL_RECONNECT', err.message), 400)
    throw err
  }
})
