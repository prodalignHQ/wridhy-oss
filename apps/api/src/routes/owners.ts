import { Hono } from 'hono'
import { randomBytes } from 'node:crypto'
import { db, financialAccounts } from '@wridhy/db'
import { owners, ownerLinkInvites, transactionOwners, users, gmailConnections, householdMembers } from '@wridhy/db'
import { linkAccountToOwner, listLinkableAccounts, acceptInvite, removeMember, setMemberRole, HouseholdError } from '@wridhy/db/household'
import { isTrustedOrigin } from '@wridhy/db/origins'
import { createAccount, isLocalInstall } from '@wridhy/db/local-account'
import { createMiddleware } from 'hono/factory'
import { z } from 'zod'
import { zValidator } from '@hono/zod-validator'
import { eq, and, inArray, isNull, or } from 'drizzle-orm'
import { authMiddleware, type AuthVariables } from '../middleware/auth.js'

export const ownersRoute = new Hono<{
  Variables: AuthVariables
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

const NOT_FOUND = { success: false, error: { code: 'NOT_FOUND', message: 'Owner not found' } } as const
const INVALID_INVITE = {
  success: false,
  error: { code: 'INVALID_INVITE', message: 'This household invite link is invalid or expired.' },
} as const

function findHouseholdOwner(householdId: string, ownerId: string) {
  return db.query.owners.findFirst({
    where: and(eq(owners.id, ownerId), eq(owners.householdId, householdId)),
  })
}

function householdErrorResponse(c: any, err: unknown) {
  if (!(err instanceof HouseholdError)) throw err
  const status = { FORBIDDEN: 403, NOT_FOUND: 404, HOUSEHOLD_NOT_EMPTY: 409, BAD_REQUEST: 400, INVALID_INVITE: 400 } as const
  return c.json({ success: false, error: { code: err.code, message: err.message } }, status[err.code])
}

ownersRoute.get('/', async (c) => {
  const userId = c.get('userId')
  const householdId = c.get('householdId')
  const memberOwnerId = c.get('memberOwnerId')

  const [data, members] = await Promise.all([
    db.query.owners.findMany({
      where: eq(owners.householdId, householdId),
      orderBy: (owners, { asc }) => [asc(owners.createdAt)],
    }),
    db.query.householdMembers.findMany({ where: eq(householdMembers.householdId, householdId) }),
  ])
  const memberByOwnerId = new Map(members.map((m) => [m.ownerId, m]))

  const linkedUserIds = Array.from(
    new Set(data.map((o) => o.linkedUserId).filter((id): id is string => Boolean(id)))
  )
  const ownerIds = data.map((o) => o.id)
  const linkedUsersMap = new Map<string, { id: string; name: string; email: string }>()
  const connsByUser = new Map<string, Array<{ googleEmail: string; ownerId: string | null }>>()
  const connsByManagedOwner = new Map<string, string[]>()

  if (linkedUserIds.length > 0) {
    const linkedUsers = await db.query.users.findMany({
      where: inArray(users.id, linkedUserIds),
      columns: { id: true, name: true, email: true },
    })
    for (const u of linkedUsers) {
      linkedUsersMap.set(u.id, u)
    }
  }

  const connFilters = [eq(gmailConnections.userId, userId)]
  if (linkedUserIds.length > 0) {
    connFilters.push(inArray(gmailConnections.userId, linkedUserIds))
  }
  if (ownerIds.length > 0) {
    connFilters.push(inArray(gmailConnections.ownerId, ownerIds))
  }

  const conns = await db.query.gmailConnections.findMany({
    where: and(or(...connFilters), eq(gmailConnections.isEnabled, true)),
    columns: { userId: true, ownerId: true, googleEmail: true },
  })
  for (const conn of conns) {
    const userList = connsByUser.get(conn.userId) ?? []
    userList.push({ googleEmail: conn.googleEmail, ownerId: conn.ownerId })
    connsByUser.set(conn.userId, userList)
    if (conn.userId === userId && conn.ownerId) {
      const ownerList = connsByManagedOwner.get(conn.ownerId) ?? []
      ownerList.push(conn.googleEmail)
      connsByManagedOwner.set(conn.ownerId, ownerList)
    }
  }

  const enriched = data.map((o) => {
    const isCurrentUser = o.id === memberOwnerId
    let gmailEmails: string[] = []
    let hasGmailConnected = false

    if (isCurrentUser) {
      gmailEmails = (connsByUser.get(userId) ?? [])
        .filter((c) => !c.ownerId || c.ownerId === memberOwnerId)
        .map((c) => c.googleEmail)
      hasGmailConnected = gmailEmails.length > 0
    } else if (o.linkedUserId) {
      const userConns = connsByUser.get(o.linkedUserId) ?? []
      hasGmailConnected = userConns.length > 0
      gmailEmails = o.gmailSyncShared ? userConns.map((c) => c.googleEmail) : []
    } else {
      gmailEmails = connsByManagedOwner.get(o.id) ?? []
      hasGmailConnected = gmailEmails.length > 0
    }

    return {
      ...o,
      isCurrentUser,
      /** Has their own login in this household */
      isMember: memberByOwnerId.has(o.id),
      role: memberByOwnerId.get(o.id)?.role ?? null,
      linkedUser: o.linkedUserId ? (linkedUsersMap.get(o.linkedUserId) ?? null) : null,
      hasGmailConnected,
      gmailEmails,
    }
  })

  return c.json({ success: true, data: enriched })
})

ownersRoute.post('/', zValidator('json', insertOwnerSchema), async (c) => {
  const userId = c.get('userId')
  const householdId = c.get('householdId')
  const { name, notes } = c.req.valid('json')

  // Pick a random color from the palette
  const color = PALETTE[Math.floor(Math.random() * PALETTE.length)]

  const [owner] = await db
    .insert(owners)
    .values({
      userId,
      householdId,
      name,
      notes,
      color,
      isDefault: false,
    })
    .returning()

  return c.json({ success: true, data: owner }, 201)
})

ownersRoute.patch('/:id', zValidator('json', updateOwnerSchema), async (c) => {
  const householdId = c.get('householdId')
  const ownerId = c.req.param('id')
  const { name, notes } = c.req.valid('json')

  const existing = await findHouseholdOwner(householdId, ownerId)

  if (!existing) {
    return c.json(NOT_FOUND, 404)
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
    .where(and(eq(owners.id, ownerId), eq(owners.householdId, householdId)))
    .returning()

  return c.json({ success: true, data: owner })
})

ownersRoute.delete('/:id', async (c) => {
  const householdId = c.get('householdId')
  const ownerId = c.req.param('id')

  // Check if owner exists and is not default
  const owner = await findHouseholdOwner(householdId, ownerId)

  if (!owner) {
    return c.json(NOT_FOUND, 404)
  }

  if (owner.isDefault) {
    return c.json({ success: false, error: { code: 'BAD_REQUEST', message: 'Cannot delete default owner' } }, 400)
  }

  const membership = await db.query.householdMembers.findFirst({ where: eq(householdMembers.ownerId, ownerId) })
  if (membership) {
    return c.json(
      {
        success: false,
        error: {
          code: 'BAD_REQUEST',
          message: 'This person has their own login. Remove their access before removing them.',
        },
      },
      400
    )
  }

  // Find the 'Self' owner for reassignment
  const selfOwner = await db.query.owners.findFirst({
    where: and(eq(owners.householdId, householdId), eq(owners.isDefault, true)),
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

    await tx.update(financialAccounts).set({ ownerId: selfOwner.id }).where(eq(financialAccounts.ownerId, ownerId))

    await tx.delete(owners).where(eq(owners.id, ownerId))
  })

  return c.json({ success: true, data: null })
})

// ─── Household membership ────────────────────────────────────────────────────

ownersRoute.post('/:id/invite', async (c) => {
  const userId = c.get('userId')
  const householdId = c.get('householdId')
  const ownerId = c.req.param('id')

  if (c.get('householdRole') !== 'admin') {
    return c.json(
      { success: false, error: { code: 'FORBIDDEN', message: 'Only a household admin can invite members.' } },
      403
    )
  }

  const owner = await findHouseholdOwner(householdId, ownerId)
  if (!owner) {
    return c.json(NOT_FOUND, 404)
  }
  const membership = await db.query.householdMembers.findFirst({ where: eq(householdMembers.ownerId, ownerId) })
  if (membership) {
    return c.json(
      { success: false, error: { code: 'BAD_REQUEST', message: 'This person already has their own login.' } },
      400
    )
  }

  const token = randomBytes(24).toString('base64url')
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)

  // The link opens the whole household, so only the newest one for a person works
  await db.delete(ownerLinkInvites).where(and(eq(ownerLinkInvites.ownerId, owner.id), isNull(ownerLinkInvites.acceptedAt)))
  await db.insert(ownerLinkInvites).values({
    ownerId: owner.id,
    createdByUserId: userId,
    token,
    expiresAt,
  })

  // Without a configured address, use the one the admin has the app open at, which may be a LAN IP
  const requestOrigin = isTrustedOrigin(c.req.raw) ? c.req.header('origin') : undefined
  const webUrl = (
    process.env['WEB_URL'] ??
    process.env['NEXT_PUBLIC_APP_URL'] ??
    requestOrigin ??
    'http://localhost:3000'
  ).replace(/\/$/, '')
  const inviteUrl = `${webUrl}/link-household?token=${encodeURIComponent(token)}`

  return c.json({ success: true, data: { token, inviteUrl, expiresAt: expiresAt.toISOString() } }, 201)
})

ownersRoute.get('/invite/:token', async (c) => {
  const token = c.req.param('token')
  const invite = await db.query.ownerLinkInvites.findFirst({
    where: eq(ownerLinkInvites.token, token),
  })
  if (!invite || invite.acceptedAt || invite.expiresAt < new Date()) {
    return c.json(INVALID_INVITE, 404)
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

  try {
    const data = await acceptInvite(userId, token, shareGmailSync)
    return c.json({ success: true, data })
  } catch (err) {
    return householdErrorResponse(c, err)
  }
})

// ─── Adding a login without an invite (local installs only) ──────────────────

const localAdminOnly = createMiddleware<{ Variables: AuthVariables }>(async (c, next) => {
  if (!isLocalInstall()) {
    return c.json({ success: false, error: { code: 'NOT_FOUND', message: 'Not found' } }, 404)
  }
  if (c.get('householdRole') !== 'admin') {
    return c.json(
      { success: false, error: { code: 'FORBIDDEN', message: 'Only a household admin can add members.' } },
      403
    )
  }
  await next()
})

/** The person in this household who has no login yet, or null. */
async function findUnlinkedOwner(householdId: string, ownerId: string) {
  const owner = await findHouseholdOwner(householdId, ownerId)
  if (!owner || owner.linkedUserId) return null
  const membership = await db.query.householdMembers.findFirst({ where: eq(householdMembers.ownerId, ownerId) })
  return membership ? null : owner
}

const ALREADY_LINKED = {
  success: false,
  error: { code: 'BAD_REQUEST', message: 'This person was not found or already has a login.' },
} as const

ownersRoute.get('/linkable-accounts', localAdminOnly, async (c) => {
  return c.json({ success: true, data: await listLinkableAccounts(c.get('userId')) })
})

const newLoginSchema = z.object({
  name: z.string().trim().min(1),
  email: z.string().trim().email(),
  password: z.string().min(8).max(128),
})

ownersRoute.post('/:id/login', localAdminOnly, zValidator('json', newLoginSchema), async (c) => {
  const ownerId = c.req.param('id')
  if (!(await findUnlinkedOwner(c.get('householdId'), ownerId))) {
    return c.json(ALREADY_LINKED, 400)
  }

  const userId = await createAccount(c.req.valid('json'))
  if (!userId) {
    return c.json(
      {
        success: false,
        error: { code: 'EMAIL_IN_USE', message: 'An account with this email already exists. Link it instead.' },
      },
      409
    )
  }

  try {
    await linkAccountToOwner(userId, ownerId)
  } catch (err) {
    return householdErrorResponse(c, err)
  }
  return c.json({ success: true, data: null }, 201)
})

const linkAccountSchema = z.object({ userId: z.string().min(1) })

ownersRoute.post('/:id/link-account', localAdminOnly, zValidator('json', linkAccountSchema), async (c) => {
  const ownerId = c.req.param('id')
  const { userId } = c.req.valid('json')
  if (!(await findUnlinkedOwner(c.get('householdId'), ownerId))) {
    return c.json(ALREADY_LINKED, 400)
  }
  if (!(await listLinkableAccounts(c.get('userId'))).some((account) => account.id === userId)) {
    return c.json(
      { success: false, error: { code: 'BAD_REQUEST', message: 'This account cannot be linked.' } },
      400
    )
  }

  try {
    await linkAccountToOwner(userId, ownerId)
  } catch (err) {
    return householdErrorResponse(c, err)
  }
  return c.json({ success: true, data: null })
})

// Leave the household (your own profile), or remove another member (admins)
ownersRoute.delete('/:id/membership', async (c) => {
  const userId = c.get('userId')
  const householdId = c.get('householdId')
  const ownerId = c.req.param('id')

  const owner = await findHouseholdOwner(householdId, ownerId)
  if (!owner) {
    return c.json(NOT_FOUND, 404)
  }

  const membership = await db.query.householdMembers.findFirst({ where: eq(householdMembers.ownerId, ownerId) })
  const memberUserId = membership?.userId ?? owner.linkedUserId
  if (!memberUserId) {
    return c.json(
      { success: false, error: { code: 'BAD_REQUEST', message: 'This person has no linked login.' } },
      400
    )
  }
  if (memberUserId !== userId && c.get('householdRole') !== 'admin') {
    return c.json(
      { success: false, error: { code: 'FORBIDDEN', message: 'Only a household admin can remove another member.' } },
      403
    )
  }

  if (!membership) {
    // A link from the old Gmail-only sharing: there is no membership to end
    await db.update(owners).set({ linkedUserId: null, gmailSyncShared: false }).where(eq(owners.id, ownerId))
    return c.json({ success: true, data: null })
  }

  try {
    await removeMember(memberUserId)
  } catch (err) {
    return householdErrorResponse(c, err)
  }
  return c.json({ success: true, data: null })
})

const roleSchema = z.object({ role: z.enum(['admin', 'member']) })

ownersRoute.patch('/:id/role', zValidator('json', roleSchema), async (c) => {
  if (c.get('householdRole') !== 'admin') {
    return c.json(
      { success: false, error: { code: 'FORBIDDEN', message: 'Only a household admin can change roles.' } },
      403
    )
  }

  try {
    await setMemberRole(c.get('householdId'), c.req.param('id'), c.req.valid('json').role)
  } catch (err) {
    return householdErrorResponse(c, err)
  }
  return c.json({ success: true, data: null })
})

const toggleSharingSchema = z.object({
  gmailSyncShared: z.boolean(),
})

ownersRoute.patch('/:id/gmail-sharing', zValidator('json', toggleSharingSchema), async (c) => {
  const userId = c.get('userId')
  const householdId = c.get('householdId')
  const ownerId = c.req.param('id')
  const { gmailSyncShared } = c.req.valid('json')

  const owner = await db.query.owners.findFirst({ where: eq(owners.id, ownerId) })
  if (!owner || (owner.householdId !== householdId && owner.linkedUserId !== userId)) {
    return c.json(NOT_FOUND, 404)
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
