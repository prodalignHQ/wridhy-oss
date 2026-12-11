import { Hono } from 'hono'
import { z } from 'zod'
import { zValidator } from '@hono/zod-validator'
import { db, isSqlite, users, accounts, gmailConnections, verifications } from '@momoney/db'
import { auth } from '@momoney/db/auth'
import { and, eq, ne, sql } from 'drizzle-orm'
import { authMiddleware } from '../middleware/auth.js'

export const profileRoute = new Hono<{
  Variables: { userId: string }
}>()

profileRoute.use('*', authMiddleware)

const updateProfileSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(100, 'Name must be 100 characters or less'),
  email: z.string().trim().email('Please enter a valid email address').max(255),
  image: z
    .string()
    .trim()
    .max(500, 'Avatar URL must be 500 characters or less')
    .refine(
      (val) => val === '' || /^https?:\/\//i.test(val),
      'Avatar URL must start with http:// or https://'
    )
    .optional()
    .nullable(),
})

const deleteAccountSchema = z.object({
  confirmEmail: z.string().trim().email('Please enter your account email address to confirm'),
})

profileRoute.get('/', async (c) => {
  const userId = c.get('userId')

  const [user, userAccounts] = await Promise.all([
    db.query.users.findFirst({
      where: eq(users.id, userId),
      columns: {
        id: true,
        name: true,
        email: true,
        emailVerified: true,
        image: true,
        createdAt: true,
        updatedAt: true,
      },
    }),
    db.query.accounts.findMany({
      where: eq(accounts.userId, userId),
      columns: { providerId: true },
    }),
  ])

  if (!user) {
    return c.json(
      { success: false, error: { code: 'NOT_FOUND', message: 'User profile not found' } },
      404
    )
  }

  return c.json({
    success: true,
    data: {
      ...user,
      linkedProviders: userAccounts.map((a) => a.providerId),
      googleOAuthConfigured: Boolean(process.env['GOOGLE_CLIENT_ID'] && process.env['GOOGLE_CLIENT_SECRET']),
    },
  })
})

profileRoute.patch('/', zValidator('json', updateProfileSchema), async (c) => {
  const userId = c.get('userId')
  const body = c.req.valid('json')
  const normalizedEmail = body.email.toLowerCase()
  const normalizedImage = body.image && body.image.length > 0 ? body.image : null

  const currentUser = await db.query.users.findFirst({
    where: eq(users.id, userId),
    columns: {
      id: true,
      email: true,
      emailVerified: true,
    },
  })

  if (!currentUser) {
    return c.json(
      { success: false, error: { code: 'NOT_FOUND', message: 'User profile not found' } },
      404
    )
  }

  const emailChanged = currentUser.email.toLowerCase() !== normalizedEmail

  if (emailChanged) {
    const existingWithEmail = await db.query.users.findFirst({
      where: and(sql`lower(${users.email}) = ${normalizedEmail}`, ne(users.id, userId)),
      columns: { id: true },
    })

    if (existingWithEmail) {
      return c.json(
        {
          success: false,
          error: {
            code: 'EMAIL_IN_USE',
            message: 'This email address is already associated with another MoMoney account.',
          },
        },
        409
      )
    }
  }

  const isLocalMode = isSqlite || process.env['MOMONEY_LOCAL_MODE'] === 'true'
  const requiresVerification = emailChanged && !isLocalMode

  const [updated] = await db
    .update(users)
    .set({
      name: body.name,
      email: normalizedEmail,
      image: normalizedImage,
      ...(requiresVerification ? { emailVerified: false } : {}),
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId))
    .returning({
      id: users.id,
      name: users.name,
      email: users.email,
      emailVerified: users.emailVerified,
      image: users.image,
      createdAt: users.createdAt,
      updatedAt: users.updatedAt,
    })

  if (!updated) {
    return c.json(
      { success: false, error: { code: 'NOT_FOUND', message: 'User profile not found' } },
      404
    )
  }

  if (emailChanged) {
    await Promise.all([
      db.delete(accounts).where(and(eq(accounts.userId, userId), eq(accounts.providerId, 'google'))),
      db.delete(gmailConnections).where(eq(gmailConnections.userId, userId)),
    ])
  }

  if (requiresVerification) {
    const webUrl = (process.env['WEB_URL'] ?? process.env['NEXT_PUBLIC_APP_URL'] ?? 'http://localhost:3000').replace(/\/$/, '')
    try {
      await auth.api.sendVerificationEmail({
        body: {
          email: normalizedEmail,
          callbackURL: `${webUrl}/dashboard`,
        },
        headers: c.req.raw.headers,
      })
    } catch (err) {
      console.warn('Failed to send re-verification email after email change:', err)
    }
  }

  return c.json({
    success: true,
    data: {
      ...updated,
      emailChanged,
      requiresVerification,
    },
  })
})

profileRoute.delete('/', zValidator('json', deleteAccountSchema), async (c) => {
  const isLocalMode = isSqlite || process.env['MOMONEY_LOCAL_MODE'] === 'true'
  if (isLocalMode) {
    return c.json(
      {
        success: false,
        error: {
          code: 'LOCAL_MODE_UNSUPPORTED',
          message: 'Account deletion is not available in local standalone mode.',
        },
      },
      400
    )
  }

  const userId = c.get('userId')
  const { confirmEmail } = c.req.valid('json')

  const currentUser = await db.query.users.findFirst({
    where: eq(users.id, userId),
    columns: {
      id: true,
      email: true,
    },
  })

  if (!currentUser) {
    return c.json(
      { success: false, error: { code: 'NOT_FOUND', message: 'User profile not found' } },
      404
    )
  }

  if (currentUser.email.toLowerCase() !== confirmEmail.toLowerCase()) {
    return c.json(
      {
        success: false,
        error: {
          code: 'EMAIL_MISMATCH',
          message: 'The email address entered does not match your account email.',
        },
      },
      400
    )
  }

  // Sign out first so Better Auth invalidates the session and returns Set-Cookie headers to clear cookies
  let signOutCookies: string[] = []
  try {
    const signOutRes = await auth.api.signOut({
      headers: c.req.raw.headers,
      asResponse: true,
    })
    signOutCookies = signOutRes.headers.getSetCookie?.() ?? []
  } catch (err) {
    console.warn('Failed to sign out before deleting account, continuing:', err)
  }

  const normalizedEmail = currentUser.email.toLowerCase()

  const deleted = await db.transaction(async (tx) => {
    await tx
      .delete(verifications)
      .where(sql`lower(${verifications.identifier}) = ${normalizedEmail}`)

    const [deletedUser] = await tx
      .delete(users)
      .where(eq(users.id, userId))
      .returning({ id: users.id })

    return deletedUser
  })

  if (!deleted) {
    return c.json(
      { success: false, error: { code: 'NOT_FOUND', message: 'User profile not found' } },
      404
    )
  }

  for (const cookie of signOutCookies) {
    c.header('Set-Cookie', cookie, { append: true })
  }

  return c.json({
    success: true,
    data: { deleted: true },
  })
})
