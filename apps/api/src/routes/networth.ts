import { Hono } from 'hono'
import { db } from '@wridhy/db'
import {
  assets,
  liabilities,
  netWorthSnapshots,
  netWorthDrafts,
  owners,
} from '@wridhy/db'
import { z } from 'zod'
import { zValidator } from '@hono/zod-validator'
import { eq, and, desc, asc, sum, or, isNull, inArray } from 'drizzle-orm'
import { authMiddleware, type AuthVariables } from '../middleware/auth.js'
import { resolveAssetTag, resolveAssetLiquidity, computeLiquidity } from '@wridhy/utils'

export const networthRoute = new Hono<{
  Variables: AuthVariables
}>()

networthRoute.use('*', authMiddleware)

// ─── Zod Schemas ─────────────────────────────────────────────────────────────

const insertAssetSchema = z.object({
  name: z.string().min(1, 'Name is required'),
  type: z.enum([
    'mutual_fund', 'stock', 'fixed_deposit', 'recurring_deposit', 'ppf', 'savings_account', 'real_estate', 'crypto', 'cash', 'other'
  ]),
  value: z.number().nonnegative('Value must be non-negative'),
  currency: z.string().default('INR'),
  valuationDate: z.string().refine((d) => !isNaN(Date.parse(d)), 'Invalid date'),
  metadata: z.record(z.any()).default({}),
  ownerId: z.string().uuid().optional().nullable(),
  equityDebtTag: z.enum(['equity', 'debt', 'mixed', 'cash']).optional().nullable(),
  liquidity: z.enum(['liquid', 'illiquid']).optional().nullable(),
}).superRefine((data, ctx) => {
  if (data.type === 'stock') {
    if (typeof data.metadata.quantity !== 'number' || typeof data.metadata.ltp !== 'number') {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Stock reqs quantity and ltp', path: ['metadata'] })
    }
  } else if (data.type === 'mutual_fund') {
    if (typeof data.metadata.investedAmount !== 'number') {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Mutual Fund reqs investedAmount', path: ['metadata'] })
    }
  } else if (['fixed_deposit', 'recurring_deposit', 'ppf'].includes(data.type)) {
     if (typeof data.metadata.investedAmount !== 'number') {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Deposit reqs investedAmount', path: ['metadata'] })
    }
  }
})

const updateAssetSchema = z.object({
  name: z.string().min(1, 'Name is required').optional(),
  type: z.enum([
    'mutual_fund', 'stock', 'fixed_deposit', 'recurring_deposit', 'ppf', 'savings_account', 'real_estate', 'crypto', 'cash', 'other'
  ]).optional(),
  value: z.number().nonnegative('Value must be non-negative').optional(),
  currency: z.string().optional(),
  valuationDate: z.string().refine((d) => !isNaN(Date.parse(d)), 'Invalid date').optional(),
  metadata: z.record(z.any()).optional(),
  ownerId: z.string().uuid().optional().nullable(),
  equityDebtTag: z.enum(['equity', 'debt', 'mixed', 'cash']).optional().nullable(),
  liquidity: z.enum(['liquid', 'illiquid']).optional().nullable(),
})

const insertLiabilitySchema = z.object({
  name: z.string().min(1, 'Name is required'),
  type: z.enum(['home_loan', 'car_loan', 'credit_card', 'student_loan', 'personal_loan', 'other']),
  outstandingAmount: z.number().nonnegative('Amount must be non-negative'),
  interestRate: z.number().nonnegative().optional(),
  monthlyPayment: z.number().nonnegative().optional(),
  ownerId: z.string().uuid().optional().nullable(),
})

const updateLiabilitySchema = insertLiabilitySchema.partial()

const draftSchema = z.object({
  assetBreakdown: z.array(z.record(z.any())).optional(),
  liabilityBreakdown: z.array(z.record(z.any())).optional(),
})

// ─── Helpers: owner filtering ────────────────────────────────────────────────

function parseOwnerIds(rawOwnerId?: string, rawOwnerIds?: string): string[] | null {
  if (rawOwnerIds) {
    const ids = rawOwnerIds.split(',').map((s) => s.trim()).filter(Boolean)
    if (ids.length > 0) return ids
  }
  if (rawOwnerId && rawOwnerId !== 'all') {
    return [rawOwnerId]
  }
  return null
}

function buildOwnerWhereClause(householdId: string, ownerIds: string[] | null, defaultOwnerId?: string) {
  if (!ownerIds || ownerIds.length === 0) {
    return {
      assetWhere: eq(assets.householdId, householdId),
      liabilityWhere: eq(liabilities.householdId, householdId),
      snapshotWhere: eq(netWorthSnapshots.householdId, householdId),
    }
  }

  const hasDefault = defaultOwnerId ? ownerIds.includes(defaultOwnerId) : false

  if (ownerIds.length === 1 && ownerIds[0]) {
    const singleId = ownerIds[0]
    if (defaultOwnerId && singleId === defaultOwnerId) {
      return {
        assetWhere: and(eq(assets.householdId, householdId), or(eq(assets.ownerId, singleId), isNull(assets.ownerId))),
        liabilityWhere: and(eq(liabilities.householdId, householdId), or(eq(liabilities.ownerId, singleId), isNull(liabilities.ownerId))),
        snapshotWhere: and(eq(netWorthSnapshots.householdId, householdId), or(eq(netWorthSnapshots.ownerId, singleId), isNull(netWorthSnapshots.ownerId))),
      }
    } else {
      return {
        assetWhere: and(eq(assets.householdId, householdId), eq(assets.ownerId, singleId)),
        liabilityWhere: and(eq(liabilities.householdId, householdId), eq(liabilities.ownerId, singleId)),
        snapshotWhere: and(eq(netWorthSnapshots.householdId, householdId), eq(netWorthSnapshots.ownerId, singleId)),
      }
    }
  }

  if (hasDefault) {
    return {
      assetWhere: and(eq(assets.householdId, householdId), or(inArray(assets.ownerId, ownerIds), isNull(assets.ownerId))),
      liabilityWhere: and(eq(liabilities.householdId, householdId), or(inArray(liabilities.ownerId, ownerIds), isNull(liabilities.ownerId))),
      snapshotWhere: and(eq(netWorthSnapshots.householdId, householdId), or(inArray(netWorthSnapshots.ownerId, ownerIds), isNull(netWorthSnapshots.ownerId))),
    }
  } else {
    return {
      assetWhere: and(eq(assets.householdId, householdId), inArray(assets.ownerId, ownerIds)),
      liabilityWhere: and(eq(liabilities.householdId, householdId), inArray(liabilities.ownerId, ownerIds)),
      snapshotWhere: and(eq(netWorthSnapshots.householdId, householdId), inArray(netWorthSnapshots.ownerId, ownerIds)),
    }
  }
}

// ─── Helper: compute live net worth ──────────────────────────────────────────

async function computeLiveNetWorth(householdId: string, rawOwnerIds?: string[] | string | null) {
  const ownerIds = Array.isArray(rawOwnerIds)
    ? rawOwnerIds
    : (rawOwnerIds && rawOwnerIds !== 'all' ? [rawOwnerIds] : null)

  const defaultOwner = await db.query.owners.findFirst({
    where: and(eq(owners.householdId, householdId), eq(owners.isDefault, true))
  })

  const { assetWhere, liabilityWhere } = buildOwnerWhereClause(householdId, ownerIds, defaultOwner?.id)

  const userAssets = await db.query.assets.findMany({
    where: assetWhere,
    orderBy: [asc(assets.type), asc(assets.createdAt)],
  })
  const userLiabilities = await db.query.liabilities.findMany({
    where: liabilityWhere,
    orderBy: [asc(liabilities.type), asc(liabilities.createdAt)],
  })

  const totalAssets = userAssets.reduce((sum, a) => sum + parseFloat(a.value as string), 0)
  const totalLiabilities = userLiabilities.reduce(
    (sum, l) => sum + parseFloat(l.outstandingAmount as string),
    0
  )

  const { liquidAssets, illiquidAssets, liquidNetWorth } = computeLiquidity(
    userAssets.map((a) => ({ type: a.type as string, value: a.value as string, liquidity: a.liquidity })),
    totalLiabilities
  )

  return {
    totalAssets,
    totalLiabilities,
    netWorth: totalAssets - totalLiabilities,
    liquidAssets,
    illiquidAssets,
    liquidNetWorth,
    assets: userAssets,
    liabilities: userLiabilities,
  }
}

// ─── GET /v1/networth — live net worth ────────────────────────────────────────

networthRoute.get('/', async (c) => {
  const householdId = c.get('householdId')
  const ownerIds = parseOwnerIds(c.req.query('ownerId'), c.req.query('ownerIds'))
  const data = await computeLiveNetWorth(householdId, ownerIds)
  return c.json({ success: true, data })
})

// ─── GET /v1/networth/history ────────────────────────────────────────────────

networthRoute.get('/history', async (c) => {
  const householdId = c.get('householdId')
  const ownerIds = parseOwnerIds(c.req.query('ownerId'), c.req.query('ownerIds'))

  let snapshots
  if (ownerIds && ownerIds.length > 0) {
    const defaultOwner = await db.query.owners.findFirst({
      where: and(eq(owners.householdId, householdId), eq(owners.isDefault, true))
    })
    const { snapshotWhere } = buildOwnerWhereClause(householdId, ownerIds, defaultOwner?.id)

    snapshots = await db.query.netWorthSnapshots.findMany({
      where: snapshotWhere,
      with: {
        owner: true,
      },
      orderBy: [asc(netWorthSnapshots.snapshotDate)],
    })
  } else {
    // Return all snapshots with their owner relations
    snapshots = await db.query.netWorthSnapshots.findMany({
      where: eq(netWorthSnapshots.householdId, householdId),
      with: {
        owner: true,
      },
      orderBy: [asc(netWorthSnapshots.snapshotDate)],
    })
  }
  return c.json({ success: true, data: snapshots })
})

// ─── POST /v1/networth/snapshot — save snapshot for current month ─────────────

networthRoute.post('/snapshot', async (c) => {
  const userId = c.get('userId')
  const householdId = c.get('householdId')
  const body = await c.req.json().catch(() => ({}))
  let ownerId = body.ownerId || c.req.query('ownerId')
  if (!ownerId) {
    ownerId = c.get('memberOwnerId')
  }

  const { totalAssets, totalLiabilities, netWorth, assets: userAssets, liabilities: userLiabilities } =
    await computeLiveNetWorth(householdId, ownerId)

  // Snapshot date = start of specified day or current day
  const now = new Date()
  let snapshotDate = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  if (body.date) {
    const parsed = new Date(body.date)
    if (!isNaN(parsed.getTime())) {
      snapshotDate = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate())
    }
  }

  const assetBreakdown = userAssets.map((a) => ({
    name: a.name,
    type: a.type as string,
    value: parseFloat(a.value as string),
    metadata: a.metadata,
    equityDebtTag: resolveAssetTag(a.type as string, a.metadata, a.equityDebtTag as any),
    liquidity: resolveAssetLiquidity(a.type as string, a.liquidity),
  }))
  const liabilityBreakdown = userLiabilities.map((l) => ({
    name: l.name,
    type: l.type,
    amount: parseFloat(l.outstandingAmount as string),
    interestRate: l.interestRate ? parseFloat(l.interestRate as string) : undefined,
    monthlyPayment: l.monthlyPayment ? parseFloat(l.monthlyPayment as string) : undefined,
  }))

  // Upsert — if snapshot for this month already exists for this owner, replace it
  const existing = await db.query.netWorthSnapshots.findFirst({
    where: and(
      eq(netWorthSnapshots.householdId, householdId),
      eq(netWorthSnapshots.ownerId, ownerId),
      eq(netWorthSnapshots.snapshotDate, snapshotDate)
    ),
  })

  let snapshot
  if (existing) {
    ;[snapshot] = await db
      .update(netWorthSnapshots)
      .set({
        totalAssets: totalAssets.toFixed(2),
        totalLiabilities: totalLiabilities.toFixed(2),
        netWorth: netWorth.toFixed(2),
        assetBreakdown,
        liabilityBreakdown,
      })
      .where(eq(netWorthSnapshots.id, existing.id))
      .returning()
  } else {
    ;[snapshot] = await db
      .insert(netWorthSnapshots)
      .values({
        userId, householdId,
        ownerId,
        snapshotDate,
        totalAssets: totalAssets.toFixed(2),
        totalLiabilities: totalLiabilities.toFixed(2),
        netWorth: netWorth.toFixed(2),
        assetBreakdown,
        liabilityBreakdown,
      })
      .returning()
  }

  // Auto-clear draft after successful snapshot
  await db.delete(netWorthDrafts).where(
    and(eq(netWorthDrafts.householdId, householdId), eq(netWorthDrafts.ownerId, ownerId))
  )

  return c.json({ success: true, data: snapshot }, existing ? 200 : 201)
})

// ─── POST /v1/networth/snapshot/:id/copy — copy old snapshot into live rows ───

networthRoute.post('/snapshot/:id/copy', async (c) => {
  const userId = c.get('userId')
  const householdId = c.get('householdId')
  const snapshotId = c.req.param('id')
  const body = await c.req.json().catch(() => ({}))
  const { adjustedAssets, adjustedLiabilities } = body

  const snapshot = await db.query.netWorthSnapshots.findFirst({
    where: and(eq(netWorthSnapshots.id, snapshotId), eq(netWorthSnapshots.householdId, householdId)),
  })

  if (!snapshot) {
    return c.json({ success: false, error: { code: 'NOT_FOUND', message: 'Snapshot not found' } }, 404)
  }

  const ownerId = snapshot.ownerId

  // Clear all current assets and liabilities for user and owner
  let deleteAssetWhereClause
  let deleteLiabilityWhereClause
  
  const defaultOwner = await db.query.owners.findFirst({
    where: and(eq(owners.householdId, householdId), eq(owners.isDefault, true))
  })
  
  if (!defaultOwner) {
    return c.json({ success: false, error: { message: 'Default owner not found' } }, 400)
  }
  
  if (ownerId) {
    if (ownerId === defaultOwner.id) {
      deleteAssetWhereClause = and(eq(assets.householdId, householdId), or(eq(assets.ownerId, ownerId), isNull(assets.ownerId)))
      deleteLiabilityWhereClause = and(eq(liabilities.householdId, householdId), or(eq(liabilities.ownerId, ownerId), isNull(liabilities.ownerId)))
    } else {
      deleteAssetWhereClause = and(eq(assets.householdId, householdId), eq(assets.ownerId, ownerId))
      deleteLiabilityWhereClause = and(eq(liabilities.householdId, householdId), eq(liabilities.ownerId, ownerId))
    }
  } else {
    const targetOwnerId = defaultOwner.id
    deleteAssetWhereClause = and(eq(assets.householdId, householdId), or(eq(assets.ownerId, targetOwnerId), isNull(assets.ownerId)))
    deleteLiabilityWhereClause = and(eq(liabilities.householdId, householdId), or(eq(liabilities.ownerId, targetOwnerId), isNull(liabilities.ownerId)))
  }

  await db.delete(assets).where(deleteAssetWhereClause)
  await db.delete(liabilities).where(deleteLiabilityWhereClause)

  // Re-insert from snapshot breakdown
  const today = new Date()
  const targetOwnerId = ownerId || defaultOwner.id

  if (adjustedAssets && adjustedAssets.length > 0) {
    const assetValues = adjustedAssets.map((a: any) => ({
      userId, householdId,
      ownerId: targetOwnerId,
      name: a.name,
      type: a.type as any,
      value: a.value.toFixed(2),
      equityDebtTag: a.equityDebtTag || undefined,
      liquidity: a.liquidity || undefined,
      metadata: a.metadata ?? {},
      currency: 'INR',
      valuationDate: today,
    }))
    await db.insert(assets).values(assetValues)
  } else if (snapshot.assetBreakdown && snapshot.assetBreakdown.length > 0) {
    const assetValues = snapshot.assetBreakdown.map((a) => ({
      userId, householdId,
      ownerId: targetOwnerId,
      name: a.name,
      type: a.type as any,
      value: a.value.toFixed(2),
      equityDebtTag: (a as any).equityDebtTag || undefined,
      liquidity: (a as any).liquidity || undefined,
      metadata: (a as any).metadata ?? {},
      currency: 'INR',
      valuationDate: today,
    }))
    await db.insert(assets).values(assetValues)
  }

  if (adjustedLiabilities && adjustedLiabilities.length > 0) {
    const liabilityValues = adjustedLiabilities.map((l: any) => ({
      userId, householdId,
      ownerId: targetOwnerId,
      name: l.name,
      type: l.type as any,
      outstandingAmount: l.outstandingAmount.toFixed(2),
      interestRate: l.interestRate !== undefined ? l.interestRate.toFixed(2) : undefined,
      monthlyPayment: l.monthlyPayment !== undefined ? l.monthlyPayment.toFixed(2) : undefined,
      lastUpdated: today,
    }))
    await db.insert(liabilities).values(liabilityValues)
  } else if (snapshot.liabilityBreakdown && snapshot.liabilityBreakdown.length > 0) {
    const liabilityValues = snapshot.liabilityBreakdown.map((l) => ({
      userId, householdId,
      ownerId: targetOwnerId,
      name: l.name,
      type: l.type as any,
      outstandingAmount: (l as any).amount?.toFixed(2) ?? '0',
      interestRate: (l as any).interestRate?.toFixed(2),
      monthlyPayment: (l as any).monthlyPayment?.toFixed(2),
      lastUpdated: today,
    }))
    await db.insert(liabilities).values(liabilityValues)
  }

  const data = await computeLiveNetWorth(householdId, targetOwnerId)
  return c.json({ success: true, data })
})

// ─── DELETE /v1/networth/snapshot/:id — delete past snapshot ──────────────────

networthRoute.delete('/snapshot/:id', async (c) => {
  const householdId = c.get('householdId')
  const snapshotId = c.req.param('id')

  const [snapshot] = await db
    .delete(netWorthSnapshots)
    .where(and(eq(netWorthSnapshots.id, snapshotId), eq(netWorthSnapshots.householdId, householdId)))
    .returning()

  if (!snapshot) {
    return c.json({ success: false, error: { code: 'NOT_FOUND', message: 'Snapshot not found' } }, 404)
  }

  return c.json({ success: true, data: null })
})

// ─── GET /v1/networth/draft ───────────────────────────────────────────────────

networthRoute.get('/draft', async (c) => {
  const householdId = c.get('householdId')
  let ownerId = c.req.query('ownerId')
  if (!ownerId) {
    ownerId = c.get('memberOwnerId')
  }
  const draft = await db.query.netWorthDrafts.findFirst({
    where: and(eq(netWorthDrafts.householdId, householdId), eq(netWorthDrafts.ownerId, ownerId)),
  })
  return c.json({ success: true, data: draft ?? null })
})

// ─── PUT /v1/networth/draft ───────────────────────────────────────────────────

networthRoute.put('/draft', zValidator('json', draftSchema), async (c) => {
  const userId = c.get('userId')
  const householdId = c.get('householdId')
  const body = c.req.valid('json')
  let ownerId = c.req.query('ownerId')
  if (!ownerId) {
    ownerId = c.get('memberOwnerId')
  }

  // Get current live state if no breakdown provided
  const { assets: userAssets, liabilities: userLiabilities } = await computeLiveNetWorth(householdId, ownerId)

  const assetBreakdown =
    body.assetBreakdown ??
    userAssets.map((a) => ({
      id: a.id,
      name: a.name,
      type: a.type,
      value: parseFloat(a.value as string),
      currency: a.currency,
      equityDebtTag: a.equityDebtTag || undefined,
      liquidity: resolveAssetLiquidity(a.type as string, a.liquidity),
      metadata: a.metadata,
      valuationDate: (a.valuationDate as Date).toISOString().split('T')[0],
    }))

  const liabilityBreakdown =
    body.liabilityBreakdown ??
    userLiabilities.map((l) => ({
      id: l.id,
      name: l.name,
      type: l.type,
      outstandingAmount: parseFloat(l.outstandingAmount as string),
      interestRate: l.interestRate ? parseFloat(l.interestRate as string) : undefined,
      monthlyPayment: l.monthlyPayment ? parseFloat(l.monthlyPayment as string) : undefined,
    }))

  const cleanAssetBreakdown = assetBreakdown.map(a => {
    const { id, ...rest } = a;
    return id ? a : rest;
  })

  const cleanLiabilityBreakdown = liabilityBreakdown.map(l => {
    const { id, ...rest } = l;
    return id ? l : rest;
  })

  // Upsert draft (unique on ownerId)
  const existing = await db.query.netWorthDrafts.findFirst({
    where: and(eq(netWorthDrafts.householdId, householdId), eq(netWorthDrafts.ownerId, ownerId)),
  })

  let draft
  if (existing) {
    ;[draft] = await db
      .update(netWorthDrafts)
      .set({ assetBreakdown: cleanAssetBreakdown, liabilityBreakdown: cleanLiabilityBreakdown, savedAt: new Date() })
      .where(and(eq(netWorthDrafts.householdId, householdId), eq(netWorthDrafts.ownerId, ownerId)))
      .returning()
  } else {
    ;[draft] = await db
      .insert(netWorthDrafts)
      .values({ userId, householdId, ownerId, assetBreakdown: cleanAssetBreakdown, liabilityBreakdown: cleanLiabilityBreakdown })
      .returning()
  }

  return c.json({ success: true, data: draft })
})

// ─── DELETE /v1/networth/draft ────────────────────────────────────────────────

networthRoute.delete('/draft', async (c) => {
  const householdId = c.get('householdId')
  let ownerId = c.req.query('ownerId')
  if (!ownerId) {
    ownerId = c.get('memberOwnerId')
  }
  await db.delete(netWorthDrafts).where(
    and(eq(netWorthDrafts.householdId, householdId), eq(netWorthDrafts.ownerId, ownerId))
  )
  return c.json({ success: true, data: null })
})

// ─── ASSETS CRUD ──────────────────────────────────────────────────────────────

networthRoute.get('/assets', async (c) => {
  const householdId = c.get('householdId')
  const ownerIds = parseOwnerIds(c.req.query('ownerId'), c.req.query('ownerIds'))
  const defaultOwner = await db.query.owners.findFirst({
    where: and(eq(owners.householdId, householdId), eq(owners.isDefault, true))
  })
  const { assetWhere } = buildOwnerWhereClause(householdId, ownerIds, defaultOwner?.id)

  const data = await db.query.assets.findMany({
    where: assetWhere,
    orderBy: [asc(assets.type), asc(assets.createdAt)],
  })
  return c.json({ success: true, data })
})

networthRoute.post('/assets', zValidator('json', insertAssetSchema), async (c) => {
  const userId = c.get('userId')
  const householdId = c.get('householdId')
  const body = c.req.valid('json')

  const tag = resolveAssetTag(body.type, body.metadata, body.equityDebtTag)

  const [asset] = await db
    .insert(assets)
    .values({
      userId, householdId,
      ownerId: body.ownerId,
      name: body.name,
      type: body.type,
      value: body.value.toFixed(2),
      equityDebtTag: tag,
      liquidity: resolveAssetLiquidity(body.type, body.liquidity),
      metadata: body.metadata,
      currency: body.currency,
      valuationDate: new Date(body.valuationDate),
    })
    .returning()

  return c.json({ success: true, data: asset }, 201)
})

networthRoute.patch('/assets/:id', zValidator('json', updateAssetSchema), async (c) => {
  const householdId = c.get('householdId')
  const assetId = c.req.param('id')
  const body = c.req.valid('json')

  const updateData: Record<string, any> = { updatedAt: new Date() }
  if (body.name !== undefined) updateData.name = body.name
  if (body.type !== undefined) updateData.type = body.type
  if (body.value !== undefined) updateData.value = body.value.toFixed(2)
  if (body.currency !== undefined) updateData.currency = body.currency
  if (body.metadata !== undefined) updateData.metadata = body.metadata
  if (body.valuationDate !== undefined) updateData.valuationDate = new Date(body.valuationDate)
  if (body.ownerId !== undefined) updateData.ownerId = body.ownerId
  if (body.equityDebtTag !== undefined) updateData.equityDebtTag = body.equityDebtTag
  if (body.liquidity !== undefined) updateData.liquidity = body.liquidity

  const [asset] = await db
    .update(assets)
    .set(updateData)
    .where(and(eq(assets.id, assetId), eq(assets.householdId, householdId)))
    .returning()

  if (!asset) {
    return c.json({ success: false, error: { code: 'NOT_FOUND', message: 'Asset not found' } }, 404)
  }

  return c.json({ success: true, data: asset })
})

networthRoute.delete('/assets/:id', async (c) => {
  const householdId = c.get('householdId')
  const assetId = c.req.param('id')

  const [asset] = await db
    .delete(assets)
    .where(and(eq(assets.id, assetId), eq(assets.householdId, householdId)))
    .returning()

  if (!asset) {
    return c.json({ success: false, error: { code: 'NOT_FOUND', message: 'Asset not found' } }, 404)
  }

  return c.json({ success: true, data: null })
})

// ─── LIABILITIES CRUD ─────────────────────────────────────────────────────────

networthRoute.get('/liabilities', async (c) => {
  const householdId = c.get('householdId')
  const ownerIds = parseOwnerIds(c.req.query('ownerId'), c.req.query('ownerIds'))
  const defaultOwner = await db.query.owners.findFirst({
    where: and(eq(owners.householdId, householdId), eq(owners.isDefault, true))
  })
  const { liabilityWhere } = buildOwnerWhereClause(householdId, ownerIds, defaultOwner?.id)

  const data = await db.query.liabilities.findMany({
    where: liabilityWhere,
    orderBy: [asc(liabilities.type), asc(liabilities.createdAt)],
  })
  return c.json({ success: true, data })
})

networthRoute.post('/liabilities', zValidator('json', insertLiabilitySchema), async (c) => {
  const userId = c.get('userId')
  const householdId = c.get('householdId')
  const body = c.req.valid('json')

  const [liability] = await db
    .insert(liabilities)
    .values({
      userId, householdId,
      ownerId: body.ownerId,
      name: body.name,
      type: body.type,
      outstandingAmount: body.outstandingAmount.toFixed(2),
      interestRate: body.interestRate !== undefined ? body.interestRate.toFixed(2) : undefined,
      monthlyPayment: body.monthlyPayment !== undefined ? body.monthlyPayment.toFixed(2) : undefined,
      lastUpdated: new Date(),
    })
    .returning()

  return c.json({ success: true, data: liability }, 201)
})

networthRoute.patch('/liabilities/:id', zValidator('json', updateLiabilitySchema), async (c) => {
  const householdId = c.get('householdId')
  const liabilityId = c.req.param('id')
  const body = c.req.valid('json')

  const updateData: Record<string, any> = { lastUpdated: new Date() }
  if (body.name !== undefined) updateData.name = body.name
  if (body.type !== undefined) updateData.type = body.type
  if (body.outstandingAmount !== undefined) updateData.outstandingAmount = body.outstandingAmount.toFixed(2)
  if (body.interestRate !== undefined) updateData.interestRate = body.interestRate.toFixed(2)
  if (body.monthlyPayment !== undefined) updateData.monthlyPayment = body.monthlyPayment.toFixed(2)
  if (body.ownerId !== undefined) updateData.ownerId = body.ownerId

  const [liability] = await db
    .update(liabilities)
    .set(updateData)
    .where(and(eq(liabilities.id, liabilityId), eq(liabilities.householdId, householdId)))
    .returning()

  if (!liability) {
    return c.json(
      { success: false, error: { code: 'NOT_FOUND', message: 'Liability not found' } },
      404
    )
  }

  return c.json({ success: true, data: liability })
})

networthRoute.delete('/liabilities/:id', async (c) => {
  const householdId = c.get('householdId')
  const liabilityId = c.req.param('id')

  const [liability] = await db
    .delete(liabilities)
    .where(and(eq(liabilities.id, liabilityId), eq(liabilities.householdId, householdId)))
    .returning()

  if (!liability) {
    return c.json(
      { success: false, error: { code: 'NOT_FOUND', message: 'Liability not found' } },
      404
    )
  }

  return c.json({ success: true, data: null })
})
