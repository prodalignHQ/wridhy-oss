import { Hono } from 'hono'
import { z } from 'zod'
import { zValidator } from '@hono/zod-validator'
import { db, isSqlite, gmailConnections, householdMembers, owners, users } from '@wridhy/db'
import { isLocalModeEnv } from '@wridhy/db/compat'
import { and, asc, eq, inArray, ne } from 'drizzle-orm'
import { authMiddleware, type AuthVariables } from '../middleware/auth.js'
import { verifyOAuthState } from '../lib/crypto.js'
import {
  buildGmailAuthUrl,
  exchangeCodeAndSaveConnection,
  importSelectedGmailAttachments,
  isGoogleOAuthConfigured,
  scanHouseholdGmailForMonth,
} from '../services/gmail.service.js'
import { enrichAfterImport } from '../services/enrichment.service.js'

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

  const parsedState = verifyOAuthState<{ userId: string; connectionId?: string; ownerId?: string }>(state)
  if (!parsedState?.userId) {
    return c.redirect(`${webUrl}/dashboard?profile=connectors&error=invalid_state`)
  }

  try {
    const result = await exchangeCodeAndSaveConnection(parsedState.userId, code, {
      ...(parsedState.ownerId ? { ownerId: parsedState.ownerId } : {}),
    })
    return c.redirect(
      `${webUrl}/dashboard?profile=connectors&connected=1&email=${encodeURIComponent(result.googleEmail)}`
    )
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

  const [selfConns, householdOwners, members, linkedToMe] = await Promise.all([
    db.query.gmailConnections.findMany({
      where: eq(gmailConnections.userId, userId),
      orderBy: (table, { asc: orderAsc }) => [orderAsc(table.createdAt)],
    }),
    db.query.owners.findMany({
      where: eq(owners.householdId, householdId),
      orderBy: (table, { asc: orderAsc }) => [orderAsc(table.createdAt)],
    }),
    db.query.householdMembers.findMany({
      where: eq(householdMembers.householdId, householdId),
    }),
    // Every profile this user's login is linked to, so they can toggle or revoke sharing
    db.query.owners.findMany({
      where: eq(owners.linkedUserId, userId),
    }),
  ])

  const linkedUserIds = Array.from(
    new Set(
      householdOwners
        .map((o) => o.linkedUserId)
        .filter((id): id is string => Boolean(id && id !== userId))
    )
  )

  const linkedConns =
    linkedUserIds.length > 0
      ? await db.query.gmailConnections.findMany({
          where: inArray(gmailConnections.userId, linkedUserIds),
          orderBy: (table, { asc: orderAsc }) => [orderAsc(table.createdAt)],
        })
      : []

  const linkedConnsByUser = new Map<string, typeof linkedConns>()
  for (const conn of linkedConns) {
    const list = linkedConnsByUser.get(conn.userId) ?? []
    list.push(conn)
    linkedConnsByUser.set(conn.userId, list)
  }

  const ownerNameMap = new Map(householdOwners.map((o) => [o.id, o.name]))

  const serializeSelfConn = (conn: typeof selfConns[number]) => ({
    id: conn.id,
    googleEmail: conn.googleEmail,
    ownerId: conn.ownerId ?? null,
    ownerName: conn.ownerId ? (ownerNameMap.get(conn.ownerId) ?? null) : null,
    isEnabled: conn.isEnabled,
    needsReconnect: conn.needsReconnect,
    lastSyncedAt: conn.lastSyncedAt,
  })

  const selfConnections = selfConns.map(serializeSelfConn)
  const primarySelfConn = selfConns.find((c) => c.isEnabled && !c.needsReconnect) ?? selfConns[0] ?? null

  // There is something to share with once someone else is on the other side of the link
  const sharing = linkedToMe.filter(
    (o) => o.householdId && (o.householdId !== householdId || members.length > 1)
  )
  const activeSelfEmails = selfConns
    .filter((c) => c.isEnabled && !c.needsReconnect)
    .map((c) => c.googleEmail)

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
        connectedEmails: activeSelfEmails,
      }
    })
  )

  return c.json({
    success: true,
    data: {
      oauthConfigured: isGoogleOAuthConfigured(),
      isLocalMode: isSqlite || isLocalModeEnv(),
      selfConnections,
      selfConnection: primarySelfConn
        ? {
            id: primarySelfConn.id,
            googleEmail: primarySelfConn.googleEmail,
            isEnabled: primarySelfConn.isEnabled,
            needsReconnect: primarySelfConn.needsReconnect,
            lastSyncedAt: primarySelfConn.lastSyncedAt,
          }
        : null,
      householdSources: householdOwners.map((o) => {
        const isCurrentUser = o.id === memberOwnerId
        const isLinked = Boolean(o.linkedUserId)
        const managedByCurrentUser = !isCurrentUser && !isLinked

        const rawConns = isCurrentUser
          ? selfConns.filter((c) => !c.ownerId || c.ownerId === memberOwnerId)
          : o.linkedUserId
            ? (linkedConnsByUser.get(o.linkedUserId) ?? [])
            : selfConns.filter((c) => c.ownerId === o.id)

        const canViewEmails = isCurrentUser || managedByCurrentUser || o.gmailSyncShared
        const visibleConns = canViewEmails ? rawConns : []
        const latestSyncedAt =
          visibleConns
            .map((c) => c.lastSyncedAt)
            .filter((d): d is Date => Boolean(d))
            .sort((a, b) => b.getTime() - a.getTime())[0] ?? null

        return {
          ownerId: o.id,
          name: o.name,
          isCurrentUser,
          isLinked,
          gmailSyncShared: o.gmailSyncShared,
          connections: visibleConns.map((c) => ({
            id: c.id,
            googleEmail: c.googleEmail,
            isEnabled: c.isEnabled,
            needsReconnect: c.needsReconnect,
            lastSyncedAt: c.lastSyncedAt,
            managedByCurrentUser,
          })),
          googleEmail: visibleConns.length > 0 ? visibleConns.map((c) => c.googleEmail).join(', ') : null,
          hasGmailConnected: rawConns.some((c) => c.isEnabled),
          needsReconnect: canViewEmails ? rawConns.some((c) => c.needsReconnect) : false,
          lastSyncedAt: latestSyncedAt,
        }
      }),
      sharedHouseholds,
    },
  })
})

gmailRoute.get('/connect', async (c) => {
  const userId = c.get('userId')
  const householdId = c.get('householdId')
  const connectionId = c.req.query('connectionId')
  const ownerId = c.req.query('ownerId')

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

  let loginHint: string | undefined
  if (connectionId) {
    const conn = await db.query.gmailConnections.findFirst({
      where: and(eq(gmailConnections.id, connectionId), eq(gmailConnections.userId, userId)),
    })
    if (!conn) {
      return c.json({ success: false, error: { code: 'NOT_FOUND', message: 'Gmail connection not found.' } }, 404)
    }
    loginHint = conn.googleEmail
  }

  if (ownerId) {
    const targetOwner = await db.query.owners.findFirst({
      where: and(eq(owners.id, ownerId), eq(owners.householdId, householdId)),
    })
    if (!targetOwner) {
      return c.json({ success: false, error: { code: 'NOT_FOUND', message: 'Household member not found.' } }, 404)
    }
    if (targetOwner.linkedUserId && targetOwner.linkedUserId !== userId) {
      return c.json(
        {
          success: false,
          error: {
            code: 'BAD_REQUEST',
            message: 'This household member manages their own account and Gmail connections.',
          },
        },
        400
      )
    }
  }

  const url = buildGmailAuthUrl({ userId, connectionId, ownerId, loginHint })
  return c.json({ success: true, data: { url } })
})

const updateConnectionSchema = z.object({
  ownerId: z.string().uuid().nullable().optional(),
  isEnabled: z.boolean().optional(),
})

gmailRoute.patch('/connections/:id', zValidator('json', updateConnectionSchema), async (c) => {
  const userId = c.get('userId')
  const householdId = c.get('householdId')
  const id = c.req.param('id')
  const { ownerId, isEnabled } = c.req.valid('json')

  const existing = await db.query.gmailConnections.findFirst({
    where: and(eq(gmailConnections.id, id), eq(gmailConnections.userId, userId)),
  })
  if (!existing) {
    return c.json({ success: false, error: { code: 'NOT_FOUND', message: 'Gmail connection not found.' } }, 404)
  }

  if (ownerId) {
    const targetOwner = await db.query.owners.findFirst({
      where: and(eq(owners.id, ownerId), eq(owners.householdId, householdId)),
    })
    if (!targetOwner) {
      return c.json({ success: false, error: { code: 'NOT_FOUND', message: 'Household member not found.' } }, 404)
    }
    if (targetOwner.linkedUserId && targetOwner.linkedUserId !== userId) {
      return c.json(
        {
          success: false,
          error: {
            code: 'BAD_REQUEST',
            message: 'This household member manages their own account and Gmail connections.',
          },
        },
        400
      )
    }
  }

  if (isEnabled === true && existing.needsReconnect) {
    return c.json(
      {
        success: false,
        error: {
          code: 'NEEDS_RECONNECT',
          message: 'Authorization expired for this Gmail account. Please reconnect it first.',
        },
      },
      400
    )
  }

  const [updated] = await db
    .update(gmailConnections)
    .set({
      ...(ownerId !== undefined ? { ownerId } : {}),
      ...(isEnabled !== undefined ? { isEnabled } : {}),
      updatedAt: new Date(),
    })
    .where(and(eq(gmailConnections.id, id), eq(gmailConnections.userId, userId)))
    .returning()

  return c.json({
    success: true,
    data: {
      id: updated!.id,
      googleEmail: updated!.googleEmail,
      ownerId: updated!.ownerId ?? null,
      isEnabled: updated!.isEnabled,
      needsReconnect: updated!.needsReconnect,
      lastSyncedAt: updated!.lastSyncedAt,
    },
  })
})

gmailRoute.delete('/connections/:id', async (c) => {
  const userId = c.get('userId')
  const id = c.req.param('id')
  const deleted = await db
    .delete(gmailConnections)
    .where(and(eq(gmailConnections.id, id), eq(gmailConnections.userId, userId)))
    .returning({ id: gmailConnections.id })

  if (deleted.length === 0) {
    return c.json({ success: false, error: { code: 'NOT_FOUND', message: 'Gmail connection not found.' } }, 404)
  }
  return c.json({ success: true, data: null })
})

gmailRoute.delete('/disconnect', async (c) => {
  const userId = c.get('userId')
  const connectionId = c.req.query('connectionId')
  if (connectionId) {
    await db
      .delete(gmailConnections)
      .where(and(eq(gmailConnections.id, connectionId), eq(gmailConnections.userId, userId)))
  } else {
    await db.delete(gmailConnections).where(eq(gmailConnections.userId, userId))
  }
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
  // One enrichment run covers everything this batch imported
  const ranges = results.flatMap((r) => (r.status === 'imported' && r.importedCount && r.dateRange ? [r.dateRange] : []))
  const enrichment = await enrichAfterImport({ userId, householdId, ranges })
  return c.json({ success: true, data: { results, enrichment } })
})
