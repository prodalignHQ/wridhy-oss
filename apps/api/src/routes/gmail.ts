import { Hono } from 'hono'
import { z } from 'zod'
import { zValidator } from '@hono/zod-validator'
import { db, gmailConnections, householdMembers, owners, users } from '@wridhy/db'
import { and, eq, inArray, ne } from 'drizzle-orm'
import { authMiddleware, type AuthVariables } from '../middleware/auth.js'
import { verifyOAuthState } from '../lib/crypto.js'
import {
  buildGmailAuthUrl,
  exchangeCodeAndSaveConnection,
  importSelectedGmailAttachments,
  isGoogleOAuthConfigured,
  scanHouseholdGmailForMonth,
} from '../services/gmail.service.js'

export const gmailRoute = new Hono<{
  Variables: AuthVariables
}>()

// ─── Public OAuth Callback (authenticated via signed state) ──────────────────

gmailRoute.get('/callback', async (c) => {
  const webUrl = (process.env['WEB_URL'] ?? process.env['NEXT_PUBLIC_APP_URL'] ?? 'http://localhost:3000').replace(/\/$/, '')
  const code = c.req.query('code')
  const state = c.req.query('state')
  const error = c.req.query('error')

  if (error) {
    return c.redirect(`${webUrl}/dashboard?profile=connectors&error=${encodeURIComponent(error)}`)
  }
  if (!code || !state) {
    return c.redirect(`${webUrl}/dashboard?profile=connectors&error=missing_code`)
  }

  const parsedState = verifyOAuthState<{ userId: string }>(state)
  if (!parsedState?.userId) {
    return c.redirect(`${webUrl}/dashboard?profile=connectors&error=invalid_state`)
  }

  try {
    await exchangeCodeAndSaveConnection(parsedState.userId, code)
    return c.redirect(`${webUrl}/dashboard?profile=connectors&connected=1`)
  } catch (err: any) {
    console.error('Gmail OAuth callback error:', err)
    return c.redirect(`${webUrl}/dashboard?profile=connectors&error=${encodeURIComponent(err?.message ?? 'oauth_failed')}`)
  }
})

// ─── Protected Routes ─────────────────────────────────────────────────────────

gmailRoute.use('*', authMiddleware)

gmailRoute.get('/status', async (c) => {
  const userId = c.get('userId')
  const householdId = c.get('householdId')
  const memberOwnerId = c.get('memberOwnerId')

  const [selfConn, householdOwners, members, linkedToMe] = await Promise.all([
    db.query.gmailConnections.findFirst({
      where: eq(gmailConnections.userId, userId),
    }),
    db.query.owners.findMany({
      where: eq(owners.householdId, householdId),
      orderBy: (table, { asc }) => [asc(table.createdAt)],
    }),
    db.query.householdMembers.findMany({
      where: eq(householdMembers.householdId, householdId),
    }),
    // Every profile this user's login is linked to, so they can toggle or revoke sharing
    db.query.owners.findMany({
      where: eq(owners.linkedUserId, userId),
    }),
  ])

  const linkedUserIds = householdOwners
    .map((o) => o.linkedUserId)
    .filter((id): id is string => Boolean(id))

  const linkedConns =
    linkedUserIds.length > 0
      ? await db.query.gmailConnections.findMany({
          where: inArray(gmailConnections.userId, linkedUserIds),
        })
      : []
  const linkedConnMap = new Map(linkedConns.map((conn) => [conn.userId, conn]))

  // There is something to share with once someone else is on the other side of the link
  const sharing = linkedToMe.filter(
    (o) => o.householdId && (o.householdId !== householdId || members.length > 1)
  )
  const sharedHouseholds = await Promise.all(
    sharing.map(async (o) => {
      const others = await db
        .select({ name: users.name, email: users.email, role: householdMembers.role })
        .from(householdMembers)
        .innerJoin(users, eq(users.id, householdMembers.userId))
        .where(and(eq(householdMembers.householdId, o.householdId!), ne(householdMembers.userId, userId)))
      return {
        ownerId: o.id,
        memberName: o.name,
        householdOwnerName: others.map((m) => m.name).join(', '),
        householdOwnerEmail: (others.find((m) => m.role === 'admin') ?? others[0])?.email ?? '',
        gmailSyncShared: o.gmailSyncShared,
      }
    })
  )

  return c.json({
    success: true,
    data: {
      oauthConfigured: isGoogleOAuthConfigured(),
      selfConnection: selfConn
        ? {
            googleEmail: selfConn.googleEmail,
            isEnabled: selfConn.isEnabled,
            needsReconnect: selfConn.needsReconnect,
            lastSyncedAt: selfConn.lastSyncedAt,
          }
        : null,
      householdSources: householdOwners.map((o) => {
        const isCurrentUser = o.id === memberOwnerId
        const conn = isCurrentUser ? selfConn : o.linkedUserId ? linkedConnMap.get(o.linkedUserId) : undefined
        return {
          ownerId: o.id,
          name: o.name,
          isCurrentUser,
          isLinked: Boolean(o.linkedUserId),
          gmailSyncShared: o.gmailSyncShared,
          googleEmail: isCurrentUser || o.gmailSyncShared ? (conn?.googleEmail ?? null) : null,
          hasGmailConnected: Boolean(conn?.isEnabled),
          needsReconnect: Boolean(conn?.needsReconnect),
          lastSyncedAt: conn?.lastSyncedAt ?? null,
        }
      }),
      sharedHouseholds,
    },
  })
})

gmailRoute.get('/connect', async (c) => {
  const userId = c.get('userId')
  if (!isGoogleOAuthConfigured()) {
    return c.json(
      {
        success: false,
        error: {
          code: 'OAUTH_NOT_CONFIGURED',
          message: 'Google OAuth is not configured on the server (missing GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).',
        },
      },
      400
    )
  }

  const url = buildGmailAuthUrl(userId)
  return c.json({ success: true, data: { url } })
})

gmailRoute.delete('/disconnect', async (c) => {
  const userId = c.get('userId')
  await db.delete(gmailConnections).where(eq(gmailConnections.userId, userId))
  return c.json({ success: true, data: null })
})

const scanSchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/, 'Month must be YYYY-MM'),
  accountId: z.string().uuid().optional(),
})

gmailRoute.post('/scan', zValidator('json', scanSchema), async (c) => {
  const userId = c.get('userId')
  const householdId = c.get('householdId')
  const { month, accountId } = c.req.valid('json')
  const data = await scanHouseholdGmailForMonth({
    userId,
    householdId,
    month,
    ...(accountId ? { accountId } : {}),
  })
  return c.json({ success: true, data })
})

const importSchema = z.object({
  items: z
    .array(
      z.object({
        connectionId: z.string().uuid(),
        messageId: z.string().min(1),
        attachmentId: z.string().min(1),
        filename: z.string().min(1),
        accountId: z.string().uuid(),
        subject: z.string().optional(),
        fromEmail: z.string().optional(),
        receivedAt: z.string().optional(),
        password: z.string().optional(),
        savePassword: z.boolean().optional(),
      })
    )
    .min(1),
})

gmailRoute.post('/import', zValidator('json', importSchema), async (c) => {
  const userId = c.get('userId')
  const householdId = c.get('householdId')
  const { items } = c.req.valid('json')
  const results = await importSelectedGmailAttachments({ userId, householdId }, items)
  return c.json({ success: true, data: { results } })
})
