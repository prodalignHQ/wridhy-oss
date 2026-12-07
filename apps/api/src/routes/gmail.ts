import { Hono } from 'hono'
import { z } from 'zod'
import { zValidator } from '@hono/zod-validator'
import { db, gmailConnections, gmailProcessedMessages, owners } from '@momoney/db'
import { eq, desc, inArray } from 'drizzle-orm'
import { authMiddleware } from '../middleware/auth.js'
import { verifyOAuthState } from '../lib/crypto.js'
import {
  buildGmailAuthUrl,
  exchangeCodeAndSaveConnection,
  importSelectedGmailAttachments,
  isGoogleOAuthConfigured,
  scanHouseholdGmailForMonth,
  syncHouseholdGmailStatements,
} from '../services/gmail.service.js'

export const gmailRoute = new Hono<{
  Variables: { userId: string }
}>()

// ─── Public OAuth Callback (authenticated via signed state) ──────────────────

gmailRoute.get('/callback', async (c) => {
  const webUrl = (process.env['WEB_URL'] ?? process.env['NEXT_PUBLIC_APP_URL'] ?? 'http://localhost:3000').replace(/\/$/, '')
  const code = c.req.query('code')
  const state = c.req.query('state')
  const error = c.req.query('error')

  if (error) {
    return c.redirect(`${webUrl}/settings/gmail?error=${encodeURIComponent(error)}`)
  }
  if (!code || !state) {
    return c.redirect(`${webUrl}/settings/gmail?error=missing_code`)
  }

  const parsedState = verifyOAuthState<{ userId: string }>(state)
  if (!parsedState?.userId) {
    return c.redirect(`${webUrl}/settings/gmail?error=invalid_state`)
  }

  try {
    await exchangeCodeAndSaveConnection(parsedState.userId, code)
    return c.redirect(`${webUrl}/settings/gmail?connected=1`)
  } catch (err: any) {
    console.error('Gmail OAuth callback error:', err)
    return c.redirect(`${webUrl}/settings/gmail?error=${encodeURIComponent(err?.message ?? 'oauth_failed')}`)
  }
})

// ─── Protected Routes ─────────────────────────────────────────────────────────

gmailRoute.use('*', authMiddleware)

gmailRoute.get('/status', async (c) => {
  const userId = c.get('userId')

  const [selfConn, householdOwners, sharedWithMe] = await Promise.all([
    db.query.gmailConnections.findFirst({
      where: eq(gmailConnections.userId, userId),
    }),
    db.query.owners.findMany({
      where: eq(owners.userId, userId),
      orderBy: (table, { asc }) => [asc(table.createdAt)],
    }),
    // Also show households where *this* user is linked as a member (so they can toggle/revoke their opt-in)
    db.query.owners.findMany({
      where: eq(owners.linkedUserId, userId),
      with: {
        user: { columns: { id: true, name: true, email: true } },
      },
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

  const allConnIds = [
    ...(selfConn ? [selfConn.id] : []),
    ...linkedConns.filter((lc) => householdOwners.some((o) => o.linkedUserId === lc.userId && o.gmailSyncShared)).map((lc) => lc.id),
  ]

  const recentMessages =
    allConnIds.length > 0
      ? await db.query.gmailProcessedMessages.findMany({
          where: inArray(gmailProcessedMessages.gmailConnectionId, allConnIds),
          orderBy: [desc(gmailProcessedMessages.createdAt)],
          limit: 25,
        })
      : []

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
        const lc = o.linkedUserId ? linkedConnMap.get(o.linkedUserId) : undefined
        return {
          ownerId: o.id,
          name: o.name,
          isDefault: o.isDefault,
          isLinked: Boolean(o.linkedUserId),
          gmailSyncShared: o.gmailSyncShared,
          googleEmail: o.isDefault
            ? (selfConn?.googleEmail ?? null)
            : o.gmailSyncShared
              ? (lc?.googleEmail ?? null)
              : null,
          hasGmailConnected: o.isDefault ? Boolean(selfConn?.isEnabled) : Boolean(lc?.isEnabled),
          needsReconnect: o.isDefault ? Boolean(selfConn?.needsReconnect) : Boolean(lc?.needsReconnect),
          lastSyncedAt: o.isDefault ? (selfConn?.lastSyncedAt ?? null) : (lc?.lastSyncedAt ?? null),
        }
      }),
      sharedHouseholds: sharedWithMe.map((o) => ({
        ownerId: o.id,
        memberName: o.name,
        householdOwnerName: o.user?.name ?? 'Unknown',
        householdOwnerEmail: o.user?.email ?? '',
        gmailSyncShared: o.gmailSyncShared,
      })),
      recentMessages,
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

gmailRoute.post('/sync', async (c) => {
  const userId = c.get('userId')
  const summary = await syncHouseholdGmailStatements(userId)
  return c.json({ success: true, data: summary })
})

const scanSchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/, 'Month must be YYYY-MM'),
  accountId: z.string().uuid().optional(),
})

gmailRoute.post('/scan', zValidator('json', scanSchema), async (c) => {
  const userId = c.get('userId')
  const { month, accountId } = c.req.valid('json')
  const data = await scanHouseholdGmailForMonth({
    householdUserId: userId,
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
  const { items } = c.req.valid('json')
  const results = await importSelectedGmailAttachments(userId, items)
  return c.json({ success: true, data: { results } })
})
