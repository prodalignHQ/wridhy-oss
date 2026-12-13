import { Hono } from 'hono'
import { db } from '@wridhy/db'
import { categorizationRules, categories, transactions, financialAccounts } from '@wridhy/db'
import { z } from 'zod'
import { zValidator } from '@hono/zod-validator'
import { and, eq, isNull, desc, sql } from 'drizzle-orm'
import { authMiddleware, type AuthVariables } from '../middleware/auth.js'
import { findCategory, CATEGORY_NOT_FOUND } from '../lib/categories.js'

export const rulesRoute = new Hono<{
  Variables: AuthVariables
}>()

rulesRoute.use('*', authMiddleware)

const insertRuleSchema = z.object({
  matchField: z.enum(['merchant', 'description', 'amount']),
  matchType: z.enum(['contains', 'equals', 'regex', 'gt', 'lt']),
  matchValue: z.string().min(1).refine(v => v.trim().length > 0, { message: 'matchValue cannot be blank' }),
  categoryId: z.string().uuid(),
  priority: z.number().int().min(1).max(9999).default(100),
})

const updateRuleSchema = z.object({
  matchField: z.enum(['merchant', 'description', 'amount']).optional(),
  matchType: z.enum(['contains', 'equals', 'regex', 'gt', 'lt']).optional(),
  matchValue: z.string().min(1).optional(),
  categoryId: z.string().uuid().optional(),
  priority: z.number().int().min(1).max(9999).optional(),
  isActive: z.boolean().optional(),
})

const previewRuleSchema = z.object({
  matchField: z.enum(['merchant', 'description', 'amount']),
  matchType: z.enum(['contains', 'equals', 'regex', 'gt', 'lt']),
  matchValue: z.string().min(1),
  categoryId: z.string().uuid(),
})

rulesRoute.get('/', async (c) => {
  const householdId = c.get('householdId')

  const data = await db.query.categorizationRules.findMany({
    where: eq(categorizationRules.householdId, householdId),
    with: {
      category: true,
    },
    orderBy: (table, { asc, desc }) => [
      desc(table.source),
      asc(table.priority),
    ],
  })

  return c.json({ success: true, data })
})

rulesRoute.post('/', zValidator('json', insertRuleSchema), async (c) => {
  const userId = c.get('userId')
  const householdId = c.get('householdId')
  const body = c.req.valid('json')

  if (!(await findCategory(householdId, body.categoryId))) return c.json(CATEGORY_NOT_FOUND, 400)

  const [rule] = await db
    .insert(categorizationRules)
    .values({
      userId, householdId,
      matchField: body.matchField,
      matchType: body.matchType,
      matchValue: body.matchValue.trim(),
      categoryId: body.categoryId,
      priority: body.priority,
      source: 'user',
      isActive: true,
    })
    .returning()

  if (!rule) {
    return c.json(
      { success: false, error: { code: 'INTERNAL_ERROR', message: 'Failed to create rule' } },
      500
    )
  }

  const ruleWithCategory = await db.query.categorizationRules.findFirst({
    where: eq(categorizationRules.id, rule.id),
    with: {
      category: true,
    },
  })

  return c.json({ success: true, data: ruleWithCategory }, 201)
})

rulesRoute.patch('/:id', zValidator('json', updateRuleSchema), async (c) => {
  const householdId = c.get('householdId')
  const ruleId = c.req.param('id')
  const body = c.req.valid('json')

  const existing = await db.query.categorizationRules.findFirst({
    where: and(
      eq(categorizationRules.id, ruleId),
      eq(categorizationRules.householdId, householdId)
    ),
  })

  if (!existing) {
    return c.json(
      { success: false, error: { code: 'NOT_FOUND', message: 'Rule not found' } },
      404
    )
  }

  if (body.categoryId && !(await findCategory(householdId, body.categoryId))) {
    return c.json(CATEGORY_NOT_FOUND, 400)
  }

  const [rule] = await db
    .update(categorizationRules)
    .set({
      ...(body.matchField ? { matchField: body.matchField } : {}),
      ...(body.matchType ? { matchType: body.matchType } : {}),
      ...(body.matchValue ? { matchValue: body.matchValue.trim() } : {}),
      ...(body.categoryId ? { categoryId: body.categoryId } : {}),
      ...(body.priority ? { priority: body.priority } : {}),
      ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
      updatedAt: new Date(),
    })
    .where(eq(categorizationRules.id, ruleId))
    .returning()

  if (!rule) {
    return c.json(
      { success: false, error: { code: 'NOT_FOUND', message: 'Rule not found' } },
      404
    )
  }

  const ruleWithCategory = await db.query.categorizationRules.findFirst({
    where: eq(categorizationRules.id, rule.id),
    with: {
      category: true,
    },
  })

  return c.json({ success: true, data: ruleWithCategory })
})

rulesRoute.delete('/:id', async (c) => {
  const householdId = c.get('householdId')
  const ruleId = c.req.param('id')

  const existing = await db.query.categorizationRules.findFirst({
    where: and(
      eq(categorizationRules.id, ruleId),
      eq(categorizationRules.householdId, householdId)
    ),
  })

  if (!existing) {
    return c.json(
      { success: false, error: { code: 'NOT_FOUND', message: 'Rule not found' } },
      404
    )
  }

  await db
    .delete(categorizationRules)
    .where(eq(categorizationRules.id, ruleId))

  return c.json({ success: true, data: null })
})

rulesRoute.post('/preview', zValidator('json', previewRuleSchema), async (c) => {
  const householdId = c.get('householdId')
  const body = c.req.valid('json')

  let whereClause = and(
    eq(transactions.householdId, householdId),
    eq(transactions.categoryId, body.categoryId)
  )

  if (body.matchField === 'description') {
    if (body.matchType === 'contains') {
      whereClause = and(
        eq(transactions.householdId, householdId),
        sql`LOWER(${transactions.description}) LIKE ${'%' + body.matchValue.toLowerCase() + '%'}`
      )
    } else if (body.matchType === 'equals') {
      whereClause = and(
        eq(transactions.householdId, householdId),
        sql`LOWER(${transactions.description}) = ${body.matchValue.toLowerCase()}`
      )
    }
  } else if (body.matchField === 'merchant') {
    if (body.matchType === 'contains') {
      whereClause = and(
        eq(transactions.householdId, householdId),
        sql`LOWER(COALESCE(${transactions.merchant}, '')) LIKE ${'%' + body.matchValue.toLowerCase() + '%'}`
      )
    } else if (body.matchType === 'equals') {
      whereClause = and(
        eq(transactions.householdId, householdId),
        sql`LOWER(COALESCE(${transactions.merchant}, '')) = ${body.matchValue.toLowerCase()}`
      )
    }
  }

  const matchingTransactions = await db
    .select({
      id: transactions.id,
      date: transactions.date,
      description: transactions.description,
      amount: transactions.amount,
      type: transactions.type,
      accountName: financialAccounts.accountName,
    })
    .from(transactions)
    .leftJoin(financialAccounts, eq(transactions.accountId, financialAccounts.id))
    .where(whereClause)
    .orderBy(desc(transactions.date))
    .limit(10)

  const countResult = await db
    .select({ count: sql<number>`count(*)` })
    .from(transactions)
    .where(whereClause)

  return c.json({
    success: true,
    data: {
      count: countResult[0]?.count || 0,
      samples: matchingTransactions,
    },
  })
})

rulesRoute.post('/reapply', async (c) => {
  const householdId = c.get('householdId')

  const userRules = await db.query.categorizationRules.findMany({
    where: eq(categorizationRules.householdId, householdId),
    orderBy: (table, { asc, desc }) => [
      desc(table.source),
      asc(table.priority),
    ],
  })

  const allCategories = await db.query.categories.findMany({
    where: eq(categories.householdId, householdId),
  })

  const categoryMap = new Map(allCategories.map((cat) => [cat.id, cat]))

  const uncategorizedTransactions = await db
    .select({
      id: transactions.id,
      description: transactions.description,
      merchant: transactions.merchant,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.householdId, householdId),
        isNull(transactions.categoryId)
      )
    )

  let updatedCount = 0

  for (const txn of uncategorizedTransactions) {
    for (const rule of userRules) {
      if (!rule.isActive) continue

      let matches = false
      const value =
        rule.matchField === 'merchant'
          ? txn.merchant || ''
          : rule.matchField === 'description'
          ? txn.description
          : ''

      if (!value) continue
      if (!rule.matchValue || !rule.matchValue.trim()) continue

      const upperValue = value.toUpperCase()
      const upperMatch = rule.matchValue.toUpperCase()

      switch (rule.matchType) {
        case 'contains':
          matches = upperValue.includes(upperMatch)
          break
        case 'equals':
          matches = upperValue === upperMatch
          break
        case 'regex':
          try {
            const regex = new RegExp(rule.matchValue, 'i')
            matches = regex.test(value)
          } catch {
            matches = false
          }
          break
      }

      if (matches) {
        await db
          .update(transactions)
          .set({ categoryId: rule.categoryId, updatedAt: new Date() })
          .where(eq(transactions.id, txn.id))
        updatedCount++
        break
      }
    }
  }

  return c.json({
    success: true,
    data: { updatedCount },
  })
})
