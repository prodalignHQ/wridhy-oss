import { Hono } from 'hono'
import { randomBytes } from 'node:crypto'
import { db } from '@momoney/db'
import { owners, ownerLinkInvites, transactionOwners, users, gmailConnections } from '@momoney/db'
import { z } from 'zod'
import { zValidator } from '@hono/zod-validator'
import { eq, and, inArray, or } from 'drizzle-orm'
import { authMiddleware } from '../middleware/auth.js'

export const ownersRoute = new Hono<{
  Variables: {
    userId: string
  }
}>()

ownersRoute.use('*', authMiddleware)

const PALETTE = ['indigo', 'emerald', 'rose', 'amber', 'sky', 'violet']

const insertOwnerSchema = z.object({
  name: z.string().min(1),
  notes: z.string().max(40).optional(),
})

const updateOwnerSchema = z.object({
  name: z.string().trim().min(1, 'Name cannot be empty').optional(),
  notes: z.string().max(40).optional(),
})

ownersRoute.get('/', async (c) => {
  const userId = c.get('userId')
  const data = await db.query.owners.findMany({
    where: eq(owners.userId, userId),
    orderBy: (owners, { asc }) => [asc(owners.createdAt)],
  })

  const linkedUserIds = data.map((o) => o.linkedUserId).filter((id): id is string => Boolean(id))
  const linkedUsersMap = new Map<string, { id: string; name: string; email: string }>()
  const gmailConnectedSet = new Set<string>()

  if (linkedUserIds.length > 0) {
    const linkedUsers = await db.query.users.findMany({
      where: inArray(users.id, linkedUserIds),
      columns: { id: true, name: true, email: true },
    })
    for (const u of linkedUsers) {
      linkedUsersMap.set(u.id, u)
    }

    const conns = await db.query.gmailConnections.findMany({
      where: and(inArray(gmailConnections.userId, linkedUserIds), eq(gmailConnections.isEnabled, true)),
      columns: { userId: true },
    })
    for (const conn of conns) {
      gmailConnectedSet.add(conn.userId)
    }
  }

  const enriched = data.map((o) => ({
    ...o,
    linkedUser: o.linkedUserId ? (linkedUsersMap.get(o.linkedUserId) ?? null) : null,
    hasGmailConnected: o.linkedUserId ? gmailConnectedSet.has(o.linkedUserId) : false,
  }))

  return c.json({ success: true, data: enriched })
})

ownersRoute.post('/', zValidator('json', insertOwnerSchema), async (c) => {
  const userId = c.get('userId')
  const { name, notes } = c.req.valid('json')
  
  // Pick a random color from the palette
  const color = PALETTE[Math.floor(Math.random() * PALETTE.length)]

  const [owner] = await db
    .insert(owners)
    .values({
      userId,
      name,
      notes,
      color,
      isDefault: false,
    })
    .returning()

  return c.json({ success: true, data: owner }, 201)
})

ownersRoute.patch('/:id', zValidator('json', updateOwnerSchema), async (c) => {
  const userId = c.get('userId')
  const ownerId = c.req.param('id')
  const { name, notes } = c.req.valid('json')

  const existing = await db.query.owners.findFirst({
    where: and(eq(owners.id, ownerId), eq(owners.userId, userId)),
  })

  if (!existing) {
    return c.json({ success: false, error: { code: 'NOT_FOUND', message: 'Owner not found' } }, 404)
  }

  if (existing.isDefault && notes !== undefined) {
    return c.json({ success: false, error: { code: 'BAD_REQUEST', message: 'Only name can be changed for default owner' } }, 400)
  }

  const updateData: { name?: string; notes?: string } = {}
  if (name !== undefined) {
    updateData.name = name
  }
  if (!existing.isDefault && notes !== undefined) {
    updateData.notes = notes
  }

  const [owner] = await db
    .update(owners)
    .set(updateData)
    .where(and(eq(owners.id, ownerId), eq(owners.userId, userId)))
    .returning()

  return c.json({ success: true, data: owner })
})

ownersRoute.delete('/:id', async (c) => {
  const userId = c.get('userId')
  const ownerId = c.req.param('id')

  // Check if owner exists and is not default
  const owner = await db.query.owners.findFirst({
    where: and(eq(owners.id, ownerId), eq(owners.userId, userId)),
  })

  if (!owner) {
    return c.json({ success: false, error: { code: 'NOT_FOUND', message: 'Owner not found' } }, 404)
  }

  if (owner.isDefault) {
    return c.json({ success: false, error: { code: 'BAD_REQUEST', message: 'Cannot delete default owner' } }, 400)
  }

  // Find the 'Self' owner for reassignment
  const selfOwner = await db.query.owners.findFirst({
    where: and(eq(owners.userId, userId), eq(owners.isDefault, true)),
  })

  if (!selfOwner) {
    return c.json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Self owner missing' } }, 500)
  }

  // Wrap in a transaction to reassign transactions before deleting
  await db.transaction(async (tx) => {
    await tx
      .update(transactionOwners)
      .set({ ownerId: selfOwner.id })
      .where(eq(transactionOwners.ownerId, ownerId))

    await tx.delete(owners).where(eq(owners.id, ownerId))
  })

  return c.json({ success: true, data: null })
})

// ─── Household Member Linking (Opt-In Wridhy Profile + Gmail Sharing) ────────

ownersRoute.post('/:id/invite', async (c) => {
  const userId = c.get('userId')
  const ownerId = c.req.param('id')

  const owner = await db.query.owners.findFirst({
    where: and(eq(owners.id, ownerId), eq(owners.userId, userId)),
  })
  if (!owner) {
    return c.json({ success: false, error: { code: 'NOT_FOUND', message: 'Owner not found' } }, 404)
  }
  if (owner.isDefault) {
    return c.json(
      { success: false, error: { code: 'BAD_REQUEST', message: 'Default Self profile is already your Wridhy account' } },
      400
    )
  }

  const token = randomBytes(24).toString('base64url')
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)

  await db.insert(ownerLinkInvites).values({
    ownerId: owner.id,
    createdByUserId: userId,
    token,
    expiresAt,
  })

  const webUrl = (process.env['WEB_URL'] ?? process.env['NEXT_PUBLIC_APP_URL'] ?? 'http://localhost:3000').replace(/\/$/, '')
  const inviteUrl = `${webUrl}/settings/link-household?token=${encodeURIComponent(token)}`

  return c.json({ success: true, data: { token, inviteUrl, expiresAt: expiresAt.toISOString() } }, 201)
})

ownersRoute.get('/invite/:token', async (c) => {
  const token = c.req.param('token')
  const invite = await db.query.ownerLinkInvites.findFirst({
    where: eq(ownerLinkInvites.token, token),
  })
  if (!invite || invite.acceptedAt || invite.expiresAt < new Date()) {
    return c.json(
      { success: false, error: { code: 'INVALID_INVITE', message: 'This household invite link is invalid or expired.' } },
      404
    )
  }

  const [owner, inviter] = await Promise.all([
    db.query.owners.findFirst({ where: eq(owners.id, invite.ownerId), columns: { id: true, name: true } }),
    db.query.users.findFirst({ where: eq(users.id, invite.createdByUserId), columns: { name: true, email: true } }),
  ])

  if (!owner || !inviter) {
    return c.json({ success: false, error: { code: 'NOT_FOUND', message: 'Invite target not found' } }, 404)
  }

  return c.json({
    success: true,
    data: {
      ownerName: owner.name,
      inviterName: inviter.name,
      inviterEmail: inviter.email,
      expiresAt: invite.expiresAt.toISOString(),
    },
  })
})

const acceptInviteSchema = z.object({
  token: z.string().min(1),
  shareGmailSync: z.boolean().default(false),
})

ownersRoute.post('/accept-invite', zValidator('json', acceptInviteSchema), async (c) => {
  const userId = c.get('userId')
  const { token, shareGmailSync } = c.req.valid('json')

  const invite = await db.query.ownerLinkInvites.findFirst({
    where: eq(ownerLinkInvites.token, token),
  })
  if (!invite || invite.acceptedAt || invite.expiresAt < new Date()) {
    return c.json(
      { success: false, error: { code: 'INVALID_INVITE', message: 'This household invite link is invalid or expired.' } },
      400
    )
  }
  if (invite.createdByUserId === userId) {
    return c.json(
      { success: false, error: { code: 'BAD_REQUEST', message: 'You cannot link a household member to your own account.' } },
      400
    )
  }

  await db.transaction(async (tx) => {
    await tx
      .update(owners)
      .set({
        linkedUserId: userId,
        gmailSyncShared: shareGmailSync,
      })
      .where(eq(owners.id, invite.ownerId))

    await tx
      .update(ownerLinkInvites)
      .set({ acceptedAt: new Date() })
      .where(eq(ownerLinkInvites.id, invite.id))
  })

  return c.json({ success: true, data: { ownerId: invite.ownerId, gmailSyncShared: shareGmailSync } })
})

const toggleSharingSchema = z.object({
  gmailSyncShared: z.boolean(),
})

ownersRoute.patch('/:id/gmail-sharing', zValidator('json', toggleSharingSchema), async (c) => {
  const userId = c.get('userId')
  const ownerId = c.req.param('id')
  const { gmailSyncShared } = c.req.valid('json')

  const owner = await db.query.owners.findFirst({
    where: and(eq(owners.id, ownerId), or(eq(owners.userId, userId), eq(owners.linkedUserId, userId))),
  })
  if (!owner) {
    return c.json({ success: false, error: { code: 'NOT_FOUND', message: 'Owner not found' } }, 404)
  }

  // Only the linked user themselves can opt IN to sharing; either party can opt OUT
  if (gmailSyncShared && owner.linkedUserId !== userId) {
    return c.json(
      {
        success: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Only the linked household member can opt in to sharing their Gmail statement sync.',
        },
      },
      403
    )
  }

  const [updated] = await db
    .update(owners)
    .set({ gmailSyncShared })
    .where(eq(owners.id, ownerId))
    .returning()

  return c.json({ success: true, data: updated })
})
