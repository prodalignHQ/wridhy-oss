import { Hono } from 'hono'
import { z } from 'zod'
import { zValidator } from '@hono/zod-validator'
import { authMiddleware, type AuthVariables } from '../middleware/auth.js'
import { InsightsService } from '../services/insights.service.js'

export const insightsRoute = new Hono<{
  Variables: AuthVariables
}>()

insightsRoute.use('*', authMiddleware)

const insightsService = new InsightsService()

const commonQuerySchema = z.object({
  ownerIds: z.string().optional().transform(v => v ? v.split(',') : undefined),
  mode: z.enum(['invoice', 'transaction']).optional().default('invoice'),
})

// ─── GET /v1/insights/monthly ─────────────────────────────────────────────────

const monthlyQuerySchema = commonQuerySchema.extend({
  month: z.string().regex(/^\d{4}-\d{2}$/), // YYYY-MM
})

insightsRoute.get('/monthly', zValidator('query', monthlyQuerySchema), async (c) => {
  const householdId = c.get('householdId')
  const { month, ownerIds, mode } = c.req.valid('query')
  
  const data = await insightsService.getMonthlyInsights(householdId, month, ownerIds, mode)
  return c.json({ success: true, data })
})

// ─── GET /v1/insights/dashboard ────────────────────────────────────────────────

const dashboardQuerySchema = monthlyQuerySchema.pick({ month: true }).extend({
  ownerId: z.string().uuid().optional(), // omitted = whole household
})

insightsRoute.get('/dashboard', zValidator('query', dashboardQuerySchema), async (c) => {
  const householdId = c.get('householdId')
  const { month, ownerId } = c.req.valid('query')

  const data = await insightsService.getDashboardSummary(householdId, month, ownerId)
  return c.json({ success: true, data })
})

// ─── GET /v1/insights/yearly ──────────────────────────────────────────────────

const yearlyQuerySchema = commonQuerySchema.extend({
  year: z.coerce.number().int(),
})

insightsRoute.get('/yearly', zValidator('query', yearlyQuerySchema), async (c) => {
  const householdId = c.get('householdId')
  const { year, ownerIds, mode } = c.req.valid('query')
  
  const data = await insightsService.getYearlyInsights(householdId, year, ownerIds, mode)
  return c.json({ success: true, data })
})

// ─── GET /v1/insights/category-comparison ──────────────────────────────────────

insightsRoute.get('/category-comparison', zValidator('query', monthlyQuerySchema), async (c) => {
  const householdId = c.get('householdId')
  const { month, ownerIds, mode } = c.req.valid('query')
  
  const data = await insightsService.getCategoryComparison(householdId, month, ownerIds, mode)
  return c.json({ success: true, data })
})

// ─── GET /v1/insights/category-averages ────────────────────────────────────────

insightsRoute.get('/category-averages', zValidator('query', monthlyQuerySchema), async (c) => {
  const householdId = c.get('householdId')
  const { month, ownerIds, mode } = c.req.valid('query')
  
  const data = await insightsService.getCategoryAverages(householdId, month, ownerIds, mode)
  return c.json({ success: true, data })
})

insightsRoute.get('/owners', (c) => c.json({ success: false, error: { code: 'NOT_IMPLEMENTED', message: 'Coming soon' } }, 501))
