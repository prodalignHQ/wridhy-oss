import { Hono } from 'hono'
import { z } from 'zod'
import { zValidator } from '@hono/zod-validator'
import { getHoldingsProvider, listHoldingsProviders } from '@wridhy/holdings'
import { authMiddleware, type AuthVariables } from '../middleware/auth.js'
import {
  HoldingsError,
  credentialKey,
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
      // One entry per household member: whether their PAN is on file, and whether it still works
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
  /** The person has agreed to the statement being read and their PAN used to open it */
  consent: z.literal(true, { errorMap: () => ({ message: 'Consent is required.' }) }),
})
const ownerQuery = z.object({ ownerId: z.string().uuid() })

/** Own PAN, or (for an admin) a family profile nobody logs in as. */
async function loadActableOwner(c: { get: (k: 'householdId' | 'householdRole' | 'memberOwnerId') => string }, ownerId: string) {
  const owner = await requireHouseholdOwner(c.get('householdId'), ownerId)
  const allowed = mayActFor({ memberOwnerId: c.get('memberOwnerId'), householdRole: c.get('householdRole') as 'admin' | 'member' }, owner)
  return allowed ? owner : null
}

/** Stores one person's PAN, with the consent that comes with it. Replaces an earlier one. */
holdingsRoute.put('/sources/:id/credentials', zValidator('json', credentialsSchema), async (c) => {
  const { ownerId, values: input } = c.req.valid('json')
  const provider = getHoldingsProvider(c.req.param('id'))
  if (!provider) return c.json(fail('NOT_FOUND', 'Unknown source.'), 404)
  try {
    if (!(await loadActableOwner(c, ownerId))) {
      return c.json(fail('FORBIDDEN', 'Each person adds their own PAN, from their own Profile.'), 403)
    }
    const values = validateCredentialValues(provider.credentials, input)
    // A PAN is printed in capitals: accept it however it was typed
    if (values['pan']) values['pan'] = values['pan'].toUpperCase()
    const problem = provider.validateCredentials(values)
    if (problem) return c.json(fail('BAD_CREDENTIALS', problem), 400)
    await saveCredentials({
      householdId: c.get('householdId'),
      userId: c.get('userId'),
      providerId: credentialKey(provider.id, ownerId),
      values: { ...values, consentedAt: new Date().toISOString() },
    })
    return c.json({ success: true, data: { connected: true } })
  } catch (err) {
    if (err instanceof CredentialsError) return c.json(fail(err.code, err.message), 400)
    if (err instanceof HoldingsError) return c.json(fail(err.code, err.message), 400)
    throw err
  }
})

/** Withdraws consent: forgets the PAN. */
holdingsRoute.delete('/sources/:id/credentials', zValidator('query', ownerQuery), async (c) => {
  const { ownerId } = c.req.valid('query')
  const provider = getHoldingsProvider(c.req.param('id'))
  if (!provider) return c.json(fail('NOT_FOUND', 'Unknown source.'), 404)
  try {
    if (!(await loadActableOwner(c, ownerId))) {
      return c.json(fail('FORBIDDEN', 'Each person manages their own PAN, from their own Profile.'), 403)
    }
  } catch (err) {
    if (err instanceof HoldingsError) return c.json(fail(err.code, err.message), 400)
    throw err
  }
  await deleteCredentials(c.get('householdId'), credentialKey(provider.id, ownerId))
  return c.json({ success: true, data: { connected: false } })
})

const syncSchema = z.object({ backfill: z.boolean().optional() })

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
    })
    return c.json({ success: true, data })
  } catch (err) {
    if (err instanceof HoldingsError) return c.json(fail(err.code, err.message), 400)
    if (err instanceof GmailReconnectError) return c.json(fail('GMAIL_RECONNECT', err.message), 400)
    throw err
  }
})
