import { db, financialAccounts, householdMembers, owners } from '@wridhy/db'
import { and, eq } from 'drizzle-orm'

export interface AccessibleAccountMeta {
  /** True when the account is held by someone other than the viewer */
  isFamilyAccount: boolean
  /** The person who holds it. Null for a joint account. */
  ownerId: string | null
  ownerName: string | null
  ownerColor: string | null
}

export type AccessibleFinancialAccount = typeof financialAccounts.$inferSelect & AccessibleAccountMeta

/** Works out who holds each account: the person chosen for it, else whoever added it. */
async function holderResolver(householdId: string) {
  const [people, members] = await Promise.all([
    db.query.owners.findMany({ where: eq(owners.householdId, householdId) }),
    db.query.householdMembers.findMany({ where: eq(householdMembers.householdId, householdId) }),
  ])
  const personById = new Map(people.map((p) => [p.id, p]))
  const ownerIdByUserId = new Map(members.map((m) => [m.userId, m.ownerId]))

  return {
    viewerOwnerId: (userId: string) => ownerIdByUserId.get(userId),
    holderOf: (account: typeof financialAccounts.$inferSelect) => {
      const holderId = account.isJoint ? null : (account.ownerId ?? ownerIdByUserId.get(account.userId))
      return holderId ? personById.get(holderId) : undefined
    },
  }
}

async function holderLabeller(householdId: string, userId: string) {
  const { holderOf, viewerOwnerId } = await holderResolver(householdId)
  const viewer = viewerOwnerId(userId)

  return (account: typeof financialAccounts.$inferSelect): AccessibleFinancialAccount => {
    const holder = holderOf(account)
    return {
      ...account,
      isFamilyAccount: Boolean(holder) && holder!.id !== viewer,
      ownerId: holder?.id ?? null,
      ownerName: holder?.name ?? null,
      ownerColor: holder?.color ?? null,
    }
  }
}

/**
 * Who pays for each account in the household, including deleted ones, whose transactions
 * still need a payer. An account nobody holds (joint) is reported with a null ownerId.
 */
export async function getAccountPayers(householdId: string) {
  const [{ holderOf }, accounts] = await Promise.all([
    holderResolver(householdId),
    db.query.financialAccounts.findMany({ where: eq(financialAccounts.householdId, householdId) }),
  ])
  return new Map(
    accounts.map((account) => {
      const holder = holderOf(account)
      const payer = holder
        ? { ownerId: holder.id, name: holder.name, color: holder.color }
        : { ownerId: null, name: 'Joint account', color: null }
      return [account.id, payer]
    })
  )
}

/** All non-deleted financial accounts in the household. Every member can use all of them. */
export async function getHouseholdAccessibleAccounts(
  householdId: string,
  userId: string
): Promise<AccessibleFinancialAccount[]> {
  const [label, accounts] = await Promise.all([
    holderLabeller(householdId, userId),
    db.query.financialAccounts.findMany({
      where: and(eq(financialAccounts.householdId, householdId), eq(financialAccounts.isDeleted, false)),
      orderBy: (table, { desc }) => [desc(table.createdAt)],
    }),
  ])
  return accounts.map(label)
}

/** A single non-deleted financial account, if it belongs to the household. */
export async function findAccessibleAccount(
  householdId: string,
  userId: string,
  accountId: string
): Promise<AccessibleFinancialAccount | null> {
  const account = await db.query.financialAccounts.findFirst({
    where: and(
      eq(financialAccounts.id, accountId),
      eq(financialAccounts.householdId, householdId),
      eq(financialAccounts.isDeleted, false)
    ),
  })
  if (!account) return null
  return (await holderLabeller(householdId, userId))(account)
}
