import { and, asc, eq, isNotNull, isNull, ne, not, sql } from 'drizzle-orm'
import {
  db,
  users,
  households,
  householdMembers,
  owners,
  ownerLinkInvites,
  gmailConnections,
  financialAccounts,
  categories,
  merchants,
  categorizationRules,
  statements,
  transactions,
  transactionEnrichments,
  integrationCredentials,
  invoices,
  assets,
  liabilities,
  netWorthSnapshots,
  netWorthDrafts,
  financialYearIncomes,
  salarySources,
  salaryRevisions,
} from './index.js'
import { seedHouseholdDefaults, convertSharedDefaults, type Executor } from './defaults.js'

export type HouseholdRole = 'admin' | 'member'

export interface HouseholdContext {
  householdId: string
  /** The person in the household that the logged-in user is */
  memberOwnerId: string
  role: HouseholdRole
}

/** Financial data a person entered. Owners are handled separately. */
const DATA_TABLES = [
  financialAccounts,
  categories,
  merchants,
  categorizationRules,
  statements,
  transactions,
  transactionEnrichments,
  integrationCredentials,
  invoices,
  assets,
  liabilities,
  netWorthSnapshots,
  netWorthDrafts,
  financialYearIncomes,
  salarySources,
  salaryRevisions,
] as const

export class HouseholdError extends Error {
  constructor(
    readonly code: 'BAD_REQUEST' | 'FORBIDDEN' | 'NOT_FOUND' | 'INVALID_INVITE' | 'HOUSEHOLD_NOT_EMPTY',
    message: string
  ) {
    super(message)
    this.name = 'HouseholdError'
  }
}

function findMembership(userId: string, tx: Executor = db) {
  return tx.query.householdMembers.findFirst({ where: eq(householdMembers.userId, userId) })
}

/** Stamps rows that have no household yet (pre-upgrade or seeded data) with the user's one. */
export async function adoptUnassignedRows(userId: string, householdId: string, tx: Executor = db) {
  for (const table of [owners, ...DATA_TABLES]) {
    await tx
      .update(table as typeof owners)
      .set({ householdId })
      .where(and(eq((table as typeof owners).userId, userId), isNull((table as typeof owners).householdId)))
  }
}

/** Gives a user a household of their own, adopting the data they already have. */
async function createHousehold(userId: string, tx: Executor): Promise<HouseholdContext> {
  const user = await tx.query.users.findFirst({ where: eq(users.id, userId), columns: { name: true } })
  if (!user) throw new HouseholdError('NOT_FOUND', 'User not found')

  const [household] = await tx
    .insert(households)
    .values({ name: `${user.name}'s Household`, createdByUserId: userId })
    .returning()
  const householdId = household!.id

  let self = await tx.query.owners.findFirst({
    where: and(eq(owners.userId, userId), eq(owners.isDefault, true), isNull(owners.householdId)),
  })
  if (!self) {
    ;[self] = await tx
      .insert(owners)
      .values({ userId, householdId, name: user.name.trim() || 'Self', color: 'indigo', isDefault: true })
      .returning()
  }

  await tx.insert(householdMembers).values({ householdId, userId, ownerId: self!.id, role: 'admin' })
  await adoptUnassignedRows(userId, householdId, tx)
  await seedHouseholdDefaults(householdId, userId, tx)
  // A link sent before households existed did not say it would open all of this data
  await tx
    .delete(ownerLinkInvites)
    .where(and(eq(ownerLinkInvites.createdByUserId, userId), isNull(ownerLinkInvites.acceptedAt)))
  await tx.update(owners).set({ linkedUserId: userId }).where(eq(owners.id, self!.id))

  return { householdId, memberOwnerId: self!.id, role: 'admin' }
}

const provisioning = new Map<string, Promise<HouseholdContext>>()

/** The user's household, creating one on first use. */
export async function ensureHousehold(userId: string): Promise<HouseholdContext> {
  const existing = await findMembership(userId)
  if (existing) {
    return { householdId: existing.householdId, memberOwnerId: existing.ownerId, role: existing.role }
  }

  // A new user's first page load fires several requests at once
  let pending = provisioning.get(userId)
  if (!pending) {
    pending = db.transaction((tx) => createHousehold(userId, tx)).finally(() => provisioning.delete(userId))
    provisioning.set(userId, pending)
  }
  return pending
}

/** True when the user's household holds nothing that would be lost by discarding it. */
async function isDisposable(householdId: string, tx: Executor): Promise<boolean> {
  const members = await tx.query.householdMembers.findMany({
    where: eq(householdMembers.householdId, householdId),
  })
  if (members.length > 1) return false

  const people = await tx.query.owners.findMany({ where: eq(owners.householdId, householdId) })
  if (people.length > 1) return false

  for (const table of DATA_TABLES) {
    // The defaults every household starts with are not the user's data
    const isDefaultRow =
      table === categories
        ? eq(categories.isSystem, true)
        : table === categorizationRules
          ? eq(categorizationRules.source, 'system')
          : undefined
    const rows = await tx
      .select({ id: (table as typeof assets).id })
      .from(table as typeof assets)
      .where(
        and(
          eq((table as typeof assets).householdId, householdId),
          isDefaultRow ? not(isDefaultRow) : undefined
        )
      )
      .limit(1)
    if (rows.length > 0) return false
  }
  return true
}

/**
 * Moves `userId` into another household as the person `ownerId`.
 * Only allowed while their own household is empty: households are never merged.
 */
async function moveIntoOwner(userId: string, ownerId: string, shareGmailSync: boolean, tx: Executor) {
  const target = await tx.query.owners.findFirst({ where: eq(owners.id, ownerId) })
  if (!target?.householdId) throw new HouseholdError('NOT_FOUND', 'Household member not found')

  const bound = await tx.query.householdMembers.findFirst({ where: eq(householdMembers.ownerId, ownerId) })
  if (bound || (target.linkedUserId && target.linkedUserId !== userId)) {
    throw new HouseholdError('BAD_REQUEST', 'This household profile is already linked to another account.')
  }

  const current = await findMembership(userId, tx)
  if (current?.householdId === target.householdId) {
    throw new HouseholdError('BAD_REQUEST', 'You are already a member of this household.')
  }
  if (current) {
    if (!(await isDisposable(current.householdId, tx))) {
      throw new HouseholdError(
        'HOUSEHOLD_NOT_EMPTY',
        'Your account already has its own data or household members. Merging households is not supported yet.'
      )
    }
    await tx.delete(householdMembers).where(eq(householdMembers.id, current.id))
    await tx.delete(categorizationRules).where(eq(categorizationRules.householdId, current.householdId))
    await tx.delete(categories).where(eq(categories.householdId, current.householdId))
    await tx.delete(owners).where(eq(owners.householdId, current.householdId))
    await tx.delete(households).where(eq(households.id, current.householdId))
  }

  // A login belongs to one household, so drop links left anywhere else
  await tx.update(owners).set({ linkedUserId: null, gmailSyncShared: false }).where(eq(owners.linkedUserId, userId))

  // Clear any Gmail connections previously tagged to this unlinked owner profile by another user
  await tx
    .update(gmailConnections)
    .set({ ownerId: null })
    .where(and(eq(gmailConnections.ownerId, ownerId), ne(gmailConnections.userId, userId)))

  await tx
    .insert(householdMembers)
    .values({ householdId: target.householdId, userId, ownerId, role: 'member' })
  await tx.update(owners).set({ linkedUserId: userId, gmailSyncShared: shareGmailSync }).where(eq(owners.id, ownerId))

  await nameDefaultOwners(target.householdId, tx)
}

/** "Self" stops making sense once a second person can see it. */
async function nameDefaultOwners(householdId: string, tx: Executor) {
  const self = await tx.query.owners.findFirst({
    where: and(eq(owners.householdId, householdId), eq(owners.isDefault, true), eq(owners.name, 'Self')),
  })
  if (!self?.linkedUserId) return
  const user = await tx.query.users.findFirst({ where: eq(users.id, self.linkedUserId), columns: { name: true } })
  if (user?.name) await tx.update(owners).set({ name: user.name }).where(eq(owners.id, self.id))
}

export async function acceptInvite(userId: string, token: string, shareGmailSync: boolean) {
  await ensureHousehold(userId)

  return db.transaction(async (tx) => {
    const invite = await tx.query.ownerLinkInvites.findFirst({ where: eq(ownerLinkInvites.token, token) })
    if (!invite || invite.acceptedAt || invite.expiresAt < new Date()) {
      throw new HouseholdError('INVALID_INVITE', 'This household invite link is invalid or expired.')
    }
    if (invite.createdByUserId === userId) {
      throw new HouseholdError('BAD_REQUEST', 'You cannot link a household member to your own account.')
    }

    // The inviter must still be in the household the invite is for
    const [target, inviter] = await Promise.all([
      tx.query.owners.findFirst({ where: eq(owners.id, invite.ownerId) }),
      findMembership(invite.createdByUserId, tx),
    ])
    if (!target || !inviter || inviter.householdId !== target.householdId) {
      throw new HouseholdError('INVALID_INVITE', 'This household invite link is no longer valid.')
    }

    await moveIntoOwner(userId, invite.ownerId, shareGmailSync, tx)
    await tx.update(ownerLinkInvites).set({ acceptedAt: new Date() }).where(eq(ownerLinkInvites.id, invite.id))

    return { ownerId: invite.ownerId, gmailSyncShared: shareGmailSync }
  })
}

/**
 * Accounts that can be added to a household directly: alone in an empty household,
 * so nobody's data is listed or moved. Only offered on local installs.
 */
export async function listLinkableAccounts(exceptUserId: string) {
  const all = await db.query.users.findMany({
    where: ne(users.id, exceptUserId),
    columns: { id: true, name: true, email: true },
  })
  const linkable: typeof all = []
  for (const user of all) {
    const membership = await findMembership(user.id)
    if (!membership || (await isDisposable(membership.householdId, db))) linkable.push(user)
  }
  return linkable
}

/** Adds an account to a household as `ownerId` without an invite. Only for local installs. */
export async function linkAccountToOwner(userId: string, ownerId: string) {
  await ensureHousehold(userId)
  await db.transaction(async (tx) => {
    // Sharing their Gmail stays their own choice
    await moveIntoOwner(userId, ownerId, false, tx)
    await tx.delete(ownerLinkInvites).where(and(eq(ownerLinkInvites.ownerId, ownerId), isNull(ownerLinkInvites.acceptedAt)))
  })
}

/**
 * Makes a member an admin, or an ordinary member again. A household always keeps one admin.
 * Admins are equals: any of them can change another's role, including whoever created the household.
 */
export async function setMemberRole(householdId: string, ownerId: string, role: HouseholdRole) {
  await db.transaction(async (tx) => {
    // Writing the household row first makes concurrent role changes take turns,
    // so two admins demoting each other cannot leave the household without one
    await tx
      .update(households)
      .set({ name: sql`${households.name}` })
      .where(eq(households.id, householdId))

    const members = await tx.query.householdMembers.findMany({
      where: eq(householdMembers.householdId, householdId),
    })
    const member = members.find((m) => m.ownerId === ownerId)
    if (!member) throw new HouseholdError('NOT_FOUND', 'This person has no login in this household.')
    if (member.role === role) return

    if (role === 'member') {
      if (!members.some((m) => m.role === 'admin' && m.id !== member.id)) {
        throw new HouseholdError('BAD_REQUEST', 'A household needs at least one admin. Make someone else an admin first.')
      }
      // Invites are an admin's to hand out, so theirs stop working
      await tx
        .delete(ownerLinkInvites)
        .where(and(eq(ownerLinkInvites.createdByUserId, member.userId), isNull(ownerLinkInvites.acceptedAt)))
    }

    await tx.update(householdMembers).set({ role }).where(eq(householdMembers.id, member.id))
  })
}

/**
 * Takes a member out of their household. What they entered stays with the household
 * and is handed to a remaining member, so deleting that login later cannot remove it.
 * Returns false when they are the only member.
 */
async function detachMember(userId: string, tx: Executor): Promise<boolean> {
  const membership = await findMembership(userId, tx)
  if (!membership) return false

  const others = await tx.query.householdMembers.findMany({
    where: and(eq(householdMembers.householdId, membership.householdId), ne(householdMembers.userId, userId)),
    orderBy: [asc(householdMembers.joinedAt)],
  })
  const heir = others.find((m) => m.role === 'admin') ?? others[0]
  if (!heir) return false

  if (heir.role !== 'admin') {
    await tx.update(householdMembers).set({ role: 'admin' }).where(eq(householdMembers.id, heir.id))
  }

  // Pin down accounts that are only theirs by virtue of having added them
  await tx
    .update(financialAccounts)
    .set({ ownerId: membership.ownerId })
    .where(
      and(
        eq(financialAccounts.userId, userId),
        eq(financialAccounts.householdId, membership.householdId),
        isNull(financialAccounts.ownerId)
      )
    )

  for (const table of [owners, ...DATA_TABLES]) {
    await tx
      .update(table as typeof owners)
      .set({ userId: heir.userId })
      .where(
        and(
          eq((table as typeof owners).householdId, membership.householdId),
          eq((table as typeof owners).userId, userId)
        )
      )
  }

  await tx.delete(ownerLinkInvites).where(eq(ownerLinkInvites.createdByUserId, userId))
  await tx.update(owners).set({ linkedUserId: null, gmailSyncShared: false }).where(eq(owners.linkedUserId, userId))
  await tx.update(gmailConnections).set({ ownerId: null }).where(eq(gmailConnections.userId, userId))
  await tx.delete(householdMembers).where(eq(householdMembers.id, membership.id))
  return true
}

/** Removes a member from their household and starts them on an empty one. */
export async function removeMember(userId: string) {
  await db.transaction(async (tx) => {
    if (!(await detachMember(userId, tx))) {
      throw new HouseholdError('BAD_REQUEST', 'You are the only member of this household.')
    }
    await createHousehold(userId, tx)
  })
}

/**
 * Deletes a login. A shared household and its data survive for the other members;
 * a household nobody else belongs to goes with the account.
 */
export async function deleteUserAccount(userId: string, alsoDelete?: (tx: Executor) => Promise<void>) {
  return db.transaction(async (tx) => {
    const membership = await findMembership(userId, tx)
    const shared = await detachMember(userId, tx)
    await alsoDelete?.(tx)
    const [deleted] = await tx.delete(users).where(eq(users.id, userId)).returning({ id: users.id })
    if (deleted && membership && !shared) {
      await tx.delete(households).where(eq(households.id, membership.householdId))
    }
    return deleted
  })
}

/**
 * Upgrades data from before households existed. Runs at startup and is safe to repeat.
 * Members linked under the old one-way sharing join the inviter's household if they
 * have no data of their own; otherwise they keep their household and the old link,
 * which still carries their Gmail sharing choice.
 */
export async function backfillHouseholds() {
  const legacyLinks = await db.query.owners.findMany({
    where: and(isNotNull(owners.linkedUserId), ne(owners.linkedUserId, owners.userId)),
    orderBy: [asc(owners.createdAt)],
  })
  const linkedUserIds = new Set(legacyLinks.map((o) => o.linkedUserId!))

  const allUsers = await db.query.users.findMany({ columns: { id: true } })

  // Everyone who is not waiting to join someone else gets a household first
  for (const { id } of allUsers) {
    if (linkedUserIds.has(id)) continue
    const { householdId } = await ensureHousehold(id)
    await adoptUnassignedRows(id, householdId)
  }

  for (const link of legacyLinks) {
    const userId = link.linkedUserId!
    if (await findMembership(userId)) continue

    await ensureHousehold(link.userId)
    // Creating their household adopts whatever data they have, which is what decides
    await ensureHousehold(userId)
    try {
      await db.transaction((tx) => moveIntoOwner(userId, link.id, link.gmailSyncShared, tx))
    } catch (err) {
      if (!(err instanceof HouseholdError)) throw err
      // They stay on their own; keep the legacy link that moving would have replaced
    }
  }

  // Anyone listed as linked whose link was since removed
  for (const { id } of allUsers) {
    const { householdId } = await ensureHousehold(id)
    await adoptUnassignedRows(id, householdId)
  }

  await convertSharedDefaults()
}
