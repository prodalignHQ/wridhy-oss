import { Hono } from 'hono'
import { db, financialAccounts, owners } from '@wridhy/db'
import { z } from 'zod'
import { zValidator } from '@hono/zod-validator'
import { eq, and } from 'drizzle-orm'
import { authMiddleware, type AuthVariables } from '../middleware/auth.js'
import { encryptSecret } from '../lib/crypto.js'
import { getHouseholdAccessibleAccounts, type AccessibleAccountMeta } from '../lib/household-accounts.js'

export const accountsRoute = new Hono<{
  Variables: AuthVariables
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
  // The person who holds it, or null for a joint account
  ownerId: z.string().uuid().nullable().optional(),
})

const updateAccountSchema = insertAccountSchema.partial()

async function isHouseholdPerson(householdId: string, ownerId: string) {
  return Boolean(
    await db.query.owners.findFirst({ where: and(eq(owners.id, ownerId), eq(owners.householdId, householdId)) })
  )
}

const PERSON_NOT_FOUND = {
  success: false as const,
  error: { code: 'BAD_REQUEST', message: 'Household member not found' },
}

function sanitizeAccount(
  account: typeof financialAccounts.$inferSelect & Partial<AccessibleAccountMeta>
) {
  const { pdfPassword, accountNumber, ...rest } = account
  return {
    ...rest,
    isFamilyAccount: account.isFamilyAccount ?? false,
    ownerId: account.ownerId ?? null,
    ownerName: account.ownerName ?? null,
    ownerColor: account.ownerColor ?? null,
    hasPdfPassword: Boolean(pdfPassword),
    hasAccountNumber: Boolean(accountNumber),
  }
}

accountsRoute.get('/', async (c) => {
  const userId = c.get('userId')
  const householdId = c.get('householdId')
  const accounts = await getHouseholdAccessibleAccounts(householdId, userId)
  return c.json({ success: true, data: accounts.map(sanitizeAccount) })
})

accountsRoute.post('/', zValidator('json', insertAccountSchema), async (c) => {
  try {
    const userId = c.get('userId')
    const householdId = c.get('householdId')
    const { pdfPassword, accountNumber, ownerId = c.get('memberOwnerId'), ...rest } = c.req.valid('json')

    if (ownerId && !(await isHouseholdPerson(householdId, ownerId))) return c.json(PERSON_NOT_FOUND, 400)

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
        userId, householdId,
        ownerId,
        isJoint: ownerId === null,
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
  const householdId = c.get('householdId')
  const accountId = c.req.param('id')
  const { pdfPassword, accountNumber, ownerId, ...rest } = c.req.valid('json')

  if (ownerId && !(await isHouseholdPerson(householdId, ownerId))) return c.json(PERSON_NOT_FOUND, 400)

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
  if (ownerId !== undefined) {
    updateValues['ownerId'] = ownerId
    updateValues['isJoint'] = ownerId === null
  }
  if (pdfPassword !== undefined) {
    updateValues['pdfPassword'] = pdfPassword ? encryptSecret(pdfPassword) : null
  }

  const [account] = await db
    .update(financialAccounts)
    .set(updateValues)
    .where(and(eq(financialAccounts.id, accountId), eq(financialAccounts.householdId, householdId)))
    .returning()

  if (!account) {
    return c.json({ success: false, error: { code: 'NOT_FOUND', message: 'Account not found' } }, 404)
  }

  return c.json({ success: true, data: sanitizeAccount(account) })
})

accountsRoute.delete('/:id', async (c) => {
  const householdId = c.get('householdId')
  const accountId = c.req.param('id')

  const [account] = await db
    .update(financialAccounts)
    .set({ isDeleted: true, updatedAt: new Date() })
    .where(and(eq(financialAccounts.id, accountId), eq(financialAccounts.householdId, householdId)))
    .returning()

  if (!account) {
    return c.json({ success: false, error: { code: 'NOT_FOUND', message: 'Account not found' } }, 404)
  }

  return c.json({ success: true, data: null })
})
