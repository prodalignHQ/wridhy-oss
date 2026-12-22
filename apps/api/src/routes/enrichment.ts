import { Hono } from 'hono'
import { z } from 'zod'
import { zValidator } from '@hono/zod-validator'
import { bodyLimit } from 'hono/body-limit'
import { and, eq } from 'drizzle-orm'
import { db, transactions, transactionEnrichments } from '@wridhy/db'
import { getEnrichmentProvider, isApiProvider, listEnrichmentCategories, listEnrichmentProviders } from '@wridhy/enrichers'
import { authMiddleware, type AuthVariables } from '../middleware/auth.js'
import {
  EnrichmentError,
  enrichHouseholdRange,
  getEnabledProviderIds,
  listSyncedOrderIds,
  MAX_PUSHED_RECORDS,
  pushBrowserRecords,
  setEnabledProviderIds,
} from '../services/enrichment.service.js'
import { GmailReconnectError } from '../services/gmail.service.js'
import {
  CredentialsError,
  deleteCredentials,
  listCredentialStatuses,
  saveCredentials,
  validateCredentialValues,
} from '../services/integration-credentials.service.js'

export const enrichmentRoute = new Hono<{ Variables: AuthVariables }>()

enrichmentRoute.use('*', authMiddleware)

const fail = (code: string, message: string) => ({ success: false as const, error: { code, message } })

/**
 * The vendors that can add order details, which ones this household turned on, and the
 * categories they fall under. The app builds its Connectors menus from this alone.
 *
 * `source` says where a vendor's orders come from: `gmail` (the connected mailbox, with the
 * senders read), `api` (the vendor's API, with the credential fields to ask for) or `browser`
 * (read by the household's own browser on the vendor's site, with the script the Sync bookmark runs). For an
 * `api` vendor, `connection` says whether the household has stored credentials and whether
 * they still work. It never contains the stored values.
 */
enrichmentRoute.get('/providers', async (c) => {
  const householdId = c.get('householdId')
  const enabled = new Set(await getEnabledProviderIds(householdId))
  const credentials = await listCredentialStatuses(householdId)
  const providers = listEnrichmentProviders().map((p) => {
    const stored = credentials.get(p.id)
    return {
      ...p,
      enabled: enabled.has(p.id),
      ...(p.source.type === 'api'
        ? {
            connection: {
              connected: Boolean(stored),
              status: stored?.status ?? null,
              lastSyncedAt: stored?.lastSyncedAt ?? null,
            },
          }
        : {}),
    }
  })
  return c.json({ success: true, data: { categories: listEnrichmentCategories(), providers } })
})

const credentialsSchema = z.object({ values: z.record(z.string(), z.unknown()) })

/** Looks up an API provider by id, or null when it does not exist or does not use credentials. */
function apiProviderOr404(id: string) {
  const provider = getEnrichmentProvider(id)
  return provider && isApiProvider(provider) ? provider : null
}

/**
 * Connect a vendor that is read through its API: stores the values typed into the form the
 * vendor declared. Replaces any earlier values and clears a "credentials rejected" mark.
 * Admins only: the values are shared by the whole household.
 */
enrichmentRoute.put('/providers/:id/credentials', zValidator('json', credentialsSchema), async (c) => {
  if (c.get('householdRole') !== 'admin') {
    return c.json(fail('FORBIDDEN', 'Only a household admin can change connector credentials.'), 403)
  }
  const provider = apiProviderOr404(c.req.param('id'))
  if (!provider) return c.json(fail('NOT_FOUND', 'This provider does not use credentials.'), 404)
  try {
    const values = validateCredentialValues(provider.source.credentials, c.req.valid('json').values)
    await saveCredentials({
      householdId: c.get('householdId'),
      userId: c.get('userId'),
      providerId: provider.id,
      values,
    })
    return c.json({ success: true, data: { connected: true } })
  } catch (err) {
    if (err instanceof CredentialsError) return c.json(fail(err.code, err.message), 400)
    throw err
  }
})

/** Disconnect: forgets the stored values. The opt-in switch is left as it was. */
enrichmentRoute.delete('/providers/:id/credentials', async (c) => {
  if (c.get('householdRole') !== 'admin') {
    return c.json(fail('FORBIDDEN', 'Only a household admin can change connector credentials.'), 403)
  }
  const provider = apiProviderOr404(c.req.param('id'))
  if (!provider) return c.json(fail('NOT_FOUND', 'This provider does not use credentials.'), 404)
  await deleteCredentials(c.get('householdId'), provider.id)
  return c.json({ success: true, data: { connected: false } })
})

const setProvidersSchema = z.object({ enabled: z.array(z.string().min(1)).max(50) })

/** Opt in or out. Replaces the household's list. */
enrichmentRoute.put('/providers', zValidator('json', setProvidersSchema), async (c) => {
  try {
    const enabled = await setEnabledProviderIds(c.get('householdId'), c.req.valid('json').enabled)
    return c.json({ success: true, data: { enabled } })
  } catch (err) {
    if (err instanceof EnrichmentError) return c.json(fail(err.code, err.message), 400)
    throw err
  }
})

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD')
const runSchema = z.object({
  from: day,
  to: day,
  providers: z.array(z.string().min(1)).optional(),
})

/** Fetches order emails for a date range and attaches them to already imported transactions. */
enrichmentRoute.post('/run', zValidator('json', runSchema), async (c) => {
  const { from, to, providers } = c.req.valid('json')
  try {
    const data = await enrichHouseholdRange({
      userId: c.get('userId'),
      householdId: c.get('householdId'),
      from,
      to,
      providerIds: providers,
    })
    return c.json({ success: true, data })
  } catch (err) {
    if (err instanceof EnrichmentError) return c.json(fail(err.code, err.message), 400)
    if (err instanceof GmailReconnectError) return c.json(fail('GMAIL_RECONNECT', err.message), 400)
    throw err
  }
})

/** For a browser-synced vendor: the order ids in a range that are already attached, so a sync can skip them. */
enrichmentRoute.get('/providers/:id/synced', zValidator('query', z.object({ from: day, to: day })), async (c) => {
  const { from, to } = c.req.valid('query')
  try {
    const orderIds = await listSyncedOrderIds({ householdId: c.get('householdId'), providerId: c.req.param('id'), from, to })
    return c.json({ success: true, data: { orderIds } })
  } catch (err) {
    if (err instanceof EnrichmentError) return c.json(fail(err.code, err.message), 400)
    throw err
  }
})

const pushSchema = z.object({
  from: day,
  to: day,
  records: z
    .array(z.object({ id: z.string().min(1).max(200), occurredAt: z.string().max(40), body: z.unknown() }))
    .max(MAX_PUSHED_RECORDS),
})

/**
 * Orders a household's browser read from a vendor's own site (the Sync bookmark), for a vendor
 * whose source is `browser`. Parsed and matched exactly like any other source. The records come
 * from the user's browser, so nothing here is trusted: they only go through the provider's own
 * `parse`, scoped to the signed-in household.
 */
enrichmentRoute.post(
  '/providers/:id/push',
  bodyLimit({
    maxSize: 25 * 1024 * 1024,
    onError: (c) => c.json(fail('PAYLOAD_TOO_LARGE', 'That is too much to read at once. Pick a shorter range.'), 413),
  }),
  zValidator('json', pushSchema),
  async (c) => {
    const { from, to, records } = c.req.valid('json')
    try {
      const data = await pushBrowserRecords({
        userId: c.get('userId'),
        householdId: c.get('householdId'),
        providerId: c.req.param('id'),
        from,
        to,
        records,
      })
      return c.json({ success: true, data })
    } catch (err) {
      if (err instanceof EnrichmentError) return c.json(fail(err.code, err.message), 400)
      throw err
    }
  }
)

/** The order details for one transaction, or null. */
enrichmentRoute.get('/transactions/:transactionId', async (c) => {
  const householdId = c.get('householdId')
  const transactionId = c.req.param('transactionId')
  const txn = await db.query.transactions.findFirst({
    where: and(eq(transactions.id, transactionId), eq(transactions.householdId, householdId)),
    columns: { id: true },
  })
  if (!txn) return c.json(fail('NOT_FOUND', 'Transaction not found'), 404)

  const row = await db.query.transactionEnrichments.findFirst({
    where: and(
      eq(transactionEnrichments.transactionId, transactionId),
      eq(transactionEnrichments.householdId, householdId)
    ),
  })
  if (!row) return c.json({ success: true, data: null })
  const { sourceRecordId: _sourceRecordId, userId: _userId, householdId: _householdId, ...data } = row
  return c.json({ success: true, data })
})
