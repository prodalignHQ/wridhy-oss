import { Hono } from 'hono'
import { db } from '@momoney/db'
import { financialAccounts } from '@momoney/db'
import { z } from 'zod'
import { zValidator } from '@hono/zod-validator'
import { eq, and } from 'drizzle-orm'
import { authMiddleware } from '../middleware/auth.js'
import { encryptSecret } from '../lib/crypto.js'

export const accountsRoute = new Hono<{
  Variables: {
    userId: string
  }
}>()

accountsRoute.use('*', authMiddleware)

const insertAccountSchema = z.object({
  accountName: z.string().min(1),
  accountType: z.enum(['bank', 'credit_card', 'wallet', 'investment']),
  bankId: z.string().min(1),
  bankName: z.string().min(1),
  cardKind: z.string().max(40).optional().nullable(),
  cardFirst4: z.string().regex(/^\d{4}$/, 'Must be 4 digits').optional().nullable(),
  cardLast4: z.string().regex(/^\d{4}$/, 'Must be 4 digits').optional().nullable(),
  pdfPassword: z.string().min(1).optional().nullable(),
  currency: z.string().default('INR'),
})

const updateAccountSchema = insertAccountSchema.partial()

function sanitizeAccount(account: typeof financialAccounts.$inferSelect) {
  const { pdfPassword, ...rest } = account
  return { ...rest, hasPdfPassword: Boolean(pdfPassword) }
}

accountsRoute.get('/', async (c) => {
  const userId = c.get('userId')
  const accounts = await db.query.financialAccounts.findMany({
    where: and(eq(financialAccounts.userId, userId), eq(financialAccounts.isDeleted, false)),
    orderBy: (accounts, { desc }) => [desc(accounts.createdAt)],
  })
  return c.json({ success: true, data: accounts.map(sanitizeAccount) })
})

accountsRoute.post('/', zValidator('json', insertAccountSchema), async (c) => {
  try {
    const userId = c.get('userId')
    const { pdfPassword, ...rest } = c.req.valid('json')

    const [account] = await db
      .insert(financialAccounts)
      .values({
        ...rest,
        ...(pdfPassword ? { pdfPassword: encryptSecret(pdfPassword) } : {}),
        userId,
      })
      .returning()

    return c.json({ success: true, data: sanitizeAccount(account!) }, 201)
  } catch (err: any) {
    console.error('Failed to create account:', err)
    return c.json(
      {
        success: false,
        error: {
          code: 'DATABASE_ERROR',
          message: err?.message || 'Failed to create account',
        },
      },
      500
    )
  }
})

accountsRoute.patch('/:id', zValidator('json', updateAccountSchema), async (c) => {
  const userId = c.get('userId')
  const accountId = c.req.param('id')
  const { pdfPassword, ...rest } = c.req.valid('json')

  const updateValues: Record<string, unknown> = {
    ...rest,
    updatedAt: new Date(),
  }
  if (pdfPassword !== undefined) {
    updateValues['pdfPassword'] = pdfPassword ? encryptSecret(pdfPassword) : null
  }

  const [account] = await db
    .update(financialAccounts)
    .set(updateValues)
    .where(and(eq(financialAccounts.id, accountId), eq(financialAccounts.userId, userId)))
    .returning()

  if (!account) {
    return c.json({ success: false, error: { code: 'NOT_FOUND', message: 'Account not found' } }, 404)
  }

  return c.json({ success: true, data: sanitizeAccount(account) })
})

accountsRoute.delete('/:id', async (c) => {
  const userId = c.get('userId')
  const accountId = c.req.param('id')

  const [account] = await db
    .update(financialAccounts)
    .set({ isDeleted: true, updatedAt: new Date() })
    .where(and(eq(financialAccounts.id, accountId), eq(financialAccounts.userId, userId)))
    .returning()

  if (!account) {
    return c.json({ success: false, error: { code: 'NOT_FOUND', message: 'Account not found' } }, 404)
  }

  return c.json({ success: true, data: null })
})
