import { Hono } from 'hono'
import { db } from '@momoney/db'
import { financialAccounts } from '@momoney/db'
import { z } from 'zod'
import { zValidator } from '@hono/zod-validator'
import { eq, and } from 'drizzle-orm'
import { authMiddleware } from '../middleware/auth.js'
import { encryptSecret } from '../lib/crypto.js'
import { getHouseholdAccessibleAccounts, type AccessibleAccountMeta } from '../lib/household-accounts.js'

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
  accountNumber: z.string().regex(/^\d{8,32}$/, 'Must be 8 to 32 digits').optional().nullable(),
  pdfPassword: z.string().min(1).optional().nullable(),
  currency: z.string().default('INR'),
})

const updateAccountSchema = insertAccountSchema.partial()

function sanitizeAccount(
  account: typeof financialAccounts.$inferSelect & Partial<AccessibleAccountMeta>
) {
  const { pdfPassword, accountNumber, ...rest } = account
  return {
    ...rest,
    isFamilyAccount: account.isFamilyAccount ?? false,
    isReadOnly: account.isReadOnly ?? false,
    ownerId: account.ownerId ?? null,
    ownerName: account.ownerName ?? null,
    ownerColor: account.ownerColor ?? null,
    hasPdfPassword: Boolean(pdfPassword),
    hasAccountNumber: Boolean(accountNumber),
  }
}

accountsRoute.get('/', async (c) => {
  const userId = c.get('userId')
  const accounts = await getHouseholdAccessibleAccounts(userId)
  return c.json({ success: true, data: accounts.map(sanitizeAccount) })
})

accountsRoute.post('/', zValidator('json', insertAccountSchema), async (c) => {
  try {
    const userId = c.get('userId')
    const { pdfPassword, accountNumber, ...rest } = c.req.valid('json')

    const derivedFirst4 = rest.cardFirst4 ?? (accountNumber ? accountNumber.slice(0, 4) : null)
    const derivedLast4 = rest.cardLast4 ?? (accountNumber ? accountNumber.slice(-4) : null)

    const [account] = await db
      .insert(financialAccounts)
      .values({
        ...rest,
        cardFirst4: derivedFirst4,
        cardLast4: derivedLast4,
        ...(accountNumber ? { accountNumber: encryptSecret(accountNumber) } : {}),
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
  const { pdfPassword, accountNumber, ...rest } = c.req.valid('json')

  const updateValues: Record<string, unknown> = {
    ...rest,
    updatedAt: new Date(),
  }
  if (accountNumber !== undefined) {
    updateValues['accountNumber'] = accountNumber ? encryptSecret(accountNumber) : null
    if (accountNumber) {
      updateValues['cardFirst4'] = rest.cardFirst4 ?? accountNumber.slice(0, 4)
      updateValues['cardLast4'] = rest.cardLast4 ?? accountNumber.slice(-4)
    }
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
