import { Hono } from 'hono'
import { z } from 'zod'
import { zValidator } from '@hono/zod-validator'
import { and, eq } from 'drizzle-orm'
import { db, transactions, transactionEnrichments } from '@wridhy/db'
import { listEnrichmentCategories, listEnrichmentProviders } from '@wridhy/enrichers'
import { authMiddleware, type AuthVariables } from '../middleware/auth.js'
import {
  EnrichmentError,
  enrichHouseholdRange,
  getEnabledProviderIds,
  setEnabledProviderIds,
} from '../services/enrichment.service.js'
import { GmailReconnectError } from '../services/gmail.service.js'

export const enrichmentRoute = new Hono<{ Variables: AuthVariables }>()

enrichmentRoute.use('*', authMiddleware)

const fail = (code: string, message: string) => ({ success: false as const, error: { code, message } })

/**
 * The vendors that can add order details, which ones this household turned on, and the
 * categories they fall under. The app builds its Connectors menus from this alone.
 */
enrichmentRoute.get('/providers', async (c) => {
  const enabled = new Set(await getEnabledProviderIds(c.get('householdId')))
  const providers = listEnrichmentProviders().map((p) => ({ ...p, enabled: enabled.has(p.id) }))
  return c.json({ success: true, data: { categories: listEnrichmentCategories(), providers } })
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
  const { gmailMessageId: _gmailMessageId, userId: _userId, householdId: _householdId, ...data } = row
  return c.json({ success: true, data })
})
