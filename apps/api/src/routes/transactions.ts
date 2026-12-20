import { Hono } from 'hono'
import { db, isSqlite } from '@wridhy/db'
import {
  transactions,
  transactionOwners,
  owners,
  categories,
  financialAccounts,
} from '@wridhy/db'
import { z } from 'zod'
import { zValidator } from '@hono/zod-validator'
import { eq, and, or, ilike, like, gte, lte, inArray, notInArray, desc, asc, sql, isNull } from 'drizzle-orm'
import { authMiddleware, type AuthVariables } from '../middleware/auth.js'
import { splitEqually } from '../lib/split.js'
import { findCategory, CATEGORY_NOT_FOUND } from '../lib/categories.js'
import { enrichmentColumns } from '../lib/enrichment-columns.js'

export const transactionsRoute = new Hono<{
  Variables: AuthVariables
}>()

// What a transaction row needs on screen. The list and the update responses share
// it, so an edited row keeps everything it was showing.
const rowRelations = {
  account: { columns: { id: true, accountName: true, accountType: true, bankName: true } },
  category: { columns: { id: true, name: true, color: true, icon: true, type: true } },
  transactionOwners: {
    with: {
      owner: { columns: { id: true, name: true, color: true, isDefault: true } },
    },
  },
  // Order details from the vendor's email, when the household fetched them
  enrichment: { columns: enrichmentColumns },
} as const

transactionsRoute.use('*', authMiddleware)

// ─── GET /v1/transactions ─────────────────────────────────────────────────────

const listQuerySchema = z.object({
  accountId: z.string().uuid().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  categoryId: z.string().optional(),
  ownerId: z.string().optional(),
  type: z.enum(['all', 'debit', 'credit']).optional(),
  nature: z.enum(['all', 'regular', 'one_time', 'investment']).optional(),
  isOneTime: z.string().optional().transform((v) => v === 'true' ? true : v === 'false' ? false : undefined),
  search: z.string().optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(200).default(50),
})

async function getUncategorizedCondition(householdId: string) {
  const uncatCategories = await db
    .select({ id: categories.id })
    .from(categories)
    .where(
      and(
        eq(categories.householdId, householdId),
        eq(sql`lower(${categories.name})`, 'uncategorized')
      )
    )
  const uncatIds = uncatCategories.map((c) => c.id)
  return uncatIds.length > 0
    ? or(isNull(transactions.categoryId), inArray(transactions.categoryId, uncatIds))!
    : isNull(transactions.categoryId)
}

async function buildTransactionConditions(
  householdId: string,
  filters: z.infer<typeof listQuerySchema>,
  uncatCondition?: ReturnType<typeof isNull> | ReturnType<typeof or>
) {
  const { accountId, startDate, endDate, categoryId, ownerId, type, nature, isOneTime, search } = filters

  const conditions = [eq(transactions.householdId, householdId)]

  if (accountId) conditions.push(eq(transactions.accountId, accountId))
  if (search) conditions.push((isSqlite ? like : ilike)(transactions.description, `%${search}%`))
  if (startDate) conditions.push(gte(transactions.date, new Date(startDate)))
  if (endDate) conditions.push(lte(transactions.date, new Date(endDate)))

  if (type && type !== 'all') {
    conditions.push(eq(transactions.type, type))
  }

  if (categoryId && categoryId !== 'all') {
    if (categoryId === 'uncategorized') {
      conditions.push(uncatCondition ?? (await getUncategorizedCondition(householdId)))
    } else {
      conditions.push(eq(transactions.categoryId, categoryId))
    }
  }

  if (nature && nature !== 'all') {
    const investmentCategories = await db
      .select({ id: categories.id })
      .from(categories)
      .where(eq(categories.type, 'investment'))
    const investmentCategoryIds = investmentCategories.map((c) => c.id)

    if (nature === 'investment') {
      if (investmentCategoryIds.length === 0) {
        return { conditions: null }
      }
      conditions.push(inArray(transactions.categoryId, investmentCategoryIds)!)
    } else if (nature === 'one_time') {
      conditions.push(eq(transactions.isOneTime, true))
      if (investmentCategoryIds.length > 0) {
        conditions.push(or(isNull(transactions.categoryId), notInArray(transactions.categoryId, investmentCategoryIds)!)!)
      }
    } else if (nature === 'regular') {
      conditions.push(eq(transactions.isOneTime, false))
      if (investmentCategoryIds.length > 0) {
        conditions.push(or(isNull(transactions.categoryId), notInArray(transactions.categoryId, investmentCategoryIds)!)!)
      }
    }
  } else if (isOneTime !== undefined) {
    conditions.push(eq(transactions.isOneTime, isOneTime))
  }

  if (ownerId && ownerId !== 'all') {
    const ids = ownerId.split(',').map((s) => s.trim()).filter(Boolean)
    if (ids.includes('unassigned')) {
      const assignedTxns = await db
        .select({ transactionId: transactionOwners.transactionId })
        .from(transactionOwners)
      const assignedIds = Array.from(new Set(assignedTxns.map((r) => r.transactionId)))

      const realOwnerIds = ids.filter((id) => id !== 'unassigned')
      if (realOwnerIds.length === 0) {
        if (assignedIds.length > 0) {
          conditions.push(notInArray(transactions.id, assignedIds)!)
        }
      } else {
        const ownerTxns = await db
          .select({ transactionId: transactionOwners.transactionId })
          .from(transactionOwners)
          .where(inArray(transactionOwners.ownerId, realOwnerIds))
        const matchedTxnIds = Array.from(new Set(ownerTxns.map((r) => r.transactionId)))
        if (assignedIds.length > 0) {
          if (matchedTxnIds.length > 0) {
            conditions.push(or(inArray(transactions.id, matchedTxnIds)!, notInArray(transactions.id, assignedIds)!)!)
          } else {
            conditions.push(notInArray(transactions.id, assignedIds)!)
          }
        }
      }
    } else if (ids.length > 0) {
      const ownerTxns = await db
        .select({ transactionId: transactionOwners.transactionId })
        .from(transactionOwners)
        .where(inArray(transactionOwners.ownerId, ids))
      const txnIds = Array.from(new Set(ownerTxns.map((r) => r.transactionId)))
      if (txnIds.length === 0) {
        return { conditions: null }
      }
      conditions.push(inArray(transactions.id, txnIds)!)
    }
  }

  return { conditions }
}

transactionsRoute.get('/', zValidator('query', listQuerySchema), async (c) => {
  const householdId = c.get('householdId')
  const query = c.req.valid('query')
  const { page, limit } = query

  const uncatCondition = await getUncategorizedCondition(householdId)
  const { conditions } = await buildTransactionConditions(householdId, query, uncatCondition)
  const { conditions: uncatBaseConditions } = query.categoryId && query.categoryId !== 'all'
    ? await buildTransactionConditions(householdId, { ...query, categoryId: undefined }, uncatCondition)
    : { conditions }

  if (!conditions) {
    return c.json({
      success: true,
      data: {
        transactions: [],
        total: 0,
        uncategorizedCount: 0,
        page,
        limit,
        totalPages: 0,
      },
    })
  }

  const offset = (page - 1) * limit

  const [rows, countResult, uncatCountResult] = await Promise.all([
    db.query.transactions.findMany({
      where: and(...conditions),
      orderBy: [desc(transactions.date), desc(transactions.createdAt), desc(transactions.id)],
      limit,
      offset,
      with: rowRelations,
    }),
    db
      .select({ count: sql<number>`count(*)` })
      .from(transactions)
      .where(and(...conditions)),
    uncatBaseConditions
      ? db
          .select({ count: sql<number>`count(*)` })
          .from(transactions)
          .where(and(...uncatBaseConditions, uncatCondition))
      : Promise.resolve([{ count: 0 }]),
  ])

  const total = Number(countResult[0]?.count ?? 0)
  const uncategorizedCount = Number(uncatCountResult[0]?.count ?? 0)

  return c.json({
    success: true,
    data: {
      transactions: rows,
      total,
      uncategorizedCount,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  })
})

// ─── PATCH /v1/transactions/:id ───────────────────────────────────────────────

const updateTxnSchema = z.object({
  comment: z.string().nullable().optional(),
  categoryId: z.string().uuid().nullable().optional(),
  isOneTime: z.boolean().optional(),
})

const bulkUpdateTxnCategorySchema = z.object({
  transactionIds: z.array(z.string().uuid()).min(1),
  categoryId: z.string().uuid().nullable(),
})

const bulkUpdateTxnOneTimeSchema = z.object({
  transactionIds: z.array(z.string().uuid()).min(1),
  isOneTime: z.boolean(),
})

const bulkUpdateTxnOwnersSchema = z.object({
  transactionIds: z.array(z.string().uuid()).min(1),
  ownerIds: z.array(z.string().uuid()).min(1),
})

transactionsRoute.patch(
  '/bulk/one-time',
  zValidator('json', bulkUpdateTxnOneTimeSchema),
  async (c) => {
    const householdId = c.get('householdId')
    const { transactionIds, isOneTime } = c.req.valid('json')
    const uniqueTransactionIds = Array.from(new Set(transactionIds))

    const updated = await db
      .update(transactions)
      .set({ isOneTime, updatedAt: new Date() })
      .where(and(eq(transactions.householdId, householdId), inArray(transactions.id, uniqueTransactionIds as string[])))
      .returning({ id: transactions.id })

    if (updated.length === 0) {
      return c.json(
        { success: false, error: { code: 'NOT_FOUND', message: 'No transactions found' } },
        404
      )
    }

    return c.json({
      success: true,
      data: {
        updatedCount: updated.length,
      },
    })
  }
)

transactionsRoute.patch(
  '/bulk/category',
  zValidator('json', bulkUpdateTxnCategorySchema),
  async (c) => {
    const householdId = c.get('householdId')
    const { transactionIds, categoryId } = c.req.valid('json')
    const uniqueTransactionIds = Array.from(new Set(transactionIds))

    if (categoryId) {
      const category = await db.query.categories.findFirst({
        where: and(
          eq(categories.id, categoryId),
          eq(categories.householdId, householdId)
        ),
      })

      if (!category) {
        return c.json(
          { success: false, error: { code: 'BAD_REQUEST', message: 'Category not found' } },
          400
        )
      }
    }

    const updated = await db
      .update(transactions)
      .set({ categoryId, updatedAt: new Date() })
      .where(and(eq(transactions.householdId, householdId), inArray(transactions.id, uniqueTransactionIds as string[])))
      .returning({ id: transactions.id })

    if (updated.length === 0) {
      return c.json(
        { success: false, error: { code: 'NOT_FOUND', message: 'No transactions found' } },
        404
      )
    }

    return c.json({
      success: true,
      data: {
        updatedCount: updated.length,
      },
    })
  }
)
 
transactionsRoute.patch(
  '/bulk/owners',
  zValidator('json', bulkUpdateTxnOwnersSchema),
  async (c) => {
    const householdId = c.get('householdId')
    const { transactionIds, ownerIds } = c.req.valid('json')
    const uniqueTransactionIds = Array.from(new Set(transactionIds))
 
    // Verify all owners belong to this user
    const validOwners = await db.query.owners.findMany({
      where: and(eq(owners.householdId, householdId), inArray(owners.id, ownerIds)),
    })
 
    if (validOwners.length !== ownerIds.length) {
      return c.json(
        { success: false, error: { code: 'BAD_REQUEST', message: 'One or more owner IDs are invalid' } },
        400
      )
    }
 
    // Fetch all transactions to ensure they belong to the user and to get their amounts
    const txns = await db.query.transactions.findMany({
      where: and(eq(transactions.householdId, householdId), inArray(transactions.id, uniqueTransactionIds as string[])),
    })
 
    if (txns.length === 0) {
      return c.json(
        { success: false, error: { code: 'NOT_FOUND', message: 'No transactions found' } },
        404
      )
    }
 
    const n = ownerIds.length
    const percentages = splitEqually(100, n)

    await db.transaction(async (tx) => {
      // 1. Delete all existing ownership records for these transactions
      await tx
        .delete(transactionOwners)
        .where(inArray(transactionOwners.transactionId, txns.map((t) => t.id)))
 
      // 2. Insert new ownership records for each transaction
      for (const txn of txns) {
        const shares = splitEqually(parseFloat(String(txn.amount)), n)

        for (const [i, ownerId] of ownerIds.entries()) {
          await tx.insert(transactionOwners).values({
            transactionId: txn.id,
            ownerId,
            amount: shares[i]!,
            percentage: percentages[i]!,
          })
        }
      }
    })

    return c.json({
      success: true,
      data: {
        updatedCount: txns.length,
      },
    })
  }
)

transactionsRoute.patch('/:id', zValidator('json', updateTxnSchema), async (c) => {
  const householdId = c.get('householdId')
  const txnId = c.req.param('id')
  const body = c.req.valid('json')

  if (body.categoryId && !(await findCategory(householdId, body.categoryId))) {
    return c.json(CATEGORY_NOT_FOUND, 400)
  }

  const [updated] = await db
    .update(transactions)
    .set({ ...body, updatedAt: new Date() })
    .where(and(eq(transactions.id, txnId), eq(transactions.householdId, householdId)))
    .returning()

  if (!updated) {
    return c.json(
      { success: false, error: { code: 'NOT_FOUND', message: 'Transaction not found' } },
      404
    )
  }

  const hydrated = await db.query.transactions.findFirst({
    where: eq(transactions.id, updated.id),
    with: rowRelations,
  })

  return c.json({ success: true, data: hydrated ?? updated })
})

// ─── PUT /v1/transactions/:id/owners ─────────────────────────────────────────

const assignOwnersSchema = z.object({
  ownerIds: z.array(z.string().uuid()).min(1),
})

transactionsRoute.put('/:id/owners', zValidator('json', assignOwnersSchema), async (c) => {
  const householdId = c.get('householdId')
  const txnId = c.req.param('id')
  const { ownerIds } = c.req.valid('json')

  // Fetch the transaction (must belong to user)
  const txn = await db.query.transactions.findFirst({
    where: and(eq(transactions.id, txnId), eq(transactions.householdId, householdId)),
  })

  if (!txn) {
    return c.json(
      { success: false, error: { code: 'NOT_FOUND', message: 'Transaction not found' } },
      404
    )
  }

  // Verify all owners belong to this user
  const validOwners = await db.query.owners.findMany({
    where: and(eq(owners.householdId, householdId), inArray(owners.id, ownerIds)),
  })

  if (validOwners.length !== ownerIds.length) {
    return c.json(
      { success: false, error: { code: 'BAD_REQUEST', message: 'One or more owner IDs are invalid' } },
      400
    )
  }

  const n = ownerIds.length
  const shares = splitEqually(parseFloat(String(txn.amount)), n)
  const percentages = splitEqually(100, n)

  // Replace all owner rows in a transaction
  await db.transaction(async (tx) => {
    await tx
      .delete(transactionOwners)
      .where(eq(transactionOwners.transactionId, txnId))

    for (const [i, ownerId] of ownerIds.entries()) {
      await tx.insert(transactionOwners).values({
        transactionId: txnId,
        ownerId,
        amount: shares[i]!,
        percentage: percentages[i]!,
      })
    }
  })

  // Return updated transaction with owners
  const updated = await db.query.transactions.findFirst({
    where: eq(transactions.id, txnId),
    with: rowRelations,
  })

  return c.json({ success: true, data: updated })
})

// ─── GET /v1/transactions/export ─────────────────────────────────────────────

transactionsRoute.get('/export', zValidator('query', listQuerySchema), async (c) => {
  const householdId = c.get('householdId')
  const query = c.req.valid('query')

  const { conditions } = await buildTransactionConditions(householdId, query)

  const header = 'Date,Description,Amount,Type,Category,Comment\n'

  if (!conditions) {
    return new Response(header, {
      headers: {
        'Content-Type': 'text/csv',
        'Content-Disposition': 'attachment; filename="transactions.csv"',
      },
    })
  }

  const rows = await db.query.transactions.findMany({
    where: and(...conditions),
    orderBy: [desc(transactions.date)],
    with: {
      category: { columns: { name: true } },
    },
  })

  const lines = rows.map((r) => {
    const date = r.date instanceof Date ? r.date.toISOString().split('T')[0] : String(r.date)
    const desc = `"${(r.description ?? '').replace(/"/g, '""')}"`
    const comment = `"${(r.comment ?? '').replace(/"/g, '""')}"`
    const category = r.category?.name ?? ''
    return `${date},${desc},${r.amount},${r.type},${category},${comment}`
  })

  const csv = header + lines.join('\n')

  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv',
      'Content-Disposition': 'attachment; filename="transactions.csv"',
    },
  })
})
