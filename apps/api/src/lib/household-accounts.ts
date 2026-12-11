import { db, financialAccounts, owners } from '@momoney/db'
import { and, eq, inArray, isNotNull } from 'drizzle-orm'

export interface AccessibleAccountMeta {
  isFamilyAccount: boolean
  isReadOnly: boolean
  ownerId: string | null
  ownerName: string | null
  ownerColor: string | null
}

export type AccessibleFinancialAccount = typeof financialAccounts.$inferSelect & AccessibleAccountMeta

/**
 * Returns all non-deleted financial accounts visible to `userId`:
 * their own accounts plus accounts belonging to any linked household member.
 */
export async function getHouseholdAccessibleAccounts(
  userId: string
): Promise<AccessibleFinancialAccount[]> {
  const linkedOwners = await db.query.owners.findMany({
    where: and(eq(owners.userId, userId), isNotNull(owners.linkedUserId)),
    columns: {
      id: true,
      name: true,
      color: true,
      linkedUserId: true,
    },
  })

  const ownerByLinkedUserId = new Map<string, { id: string; name: string; color: string }>()
  for (const owner of linkedOwners) {
    if (owner.linkedUserId && owner.linkedUserId !== userId && !ownerByLinkedUserId.has(owner.linkedUserId)) {
      ownerByLinkedUserId.set(owner.linkedUserId, {
        id: owner.id,
        name: owner.name,
        color: owner.color,
      })
    }
  }

  const accessibleUserIds = [userId, ...ownerByLinkedUserId.keys()]

  const accounts = await db.query.financialAccounts.findMany({
    where: and(inArray(financialAccounts.userId, accessibleUserIds), eq(financialAccounts.isDeleted, false)),
    orderBy: (table, { desc }) => [desc(table.createdAt)],
  })

  return accounts.map((account) => {
    const isFamilyAccount = account.userId !== userId
    const owner = isFamilyAccount ? ownerByLinkedUserId.get(account.userId) : undefined
    return {
      ...account,
      isFamilyAccount,
      isReadOnly: isFamilyAccount,
      ownerId: owner?.id ?? null,
      ownerName: owner?.name ?? null,
      ownerColor: owner?.color ?? null,
    }
  })
}

/**
 * Finds a single non-deleted financial account if it belongs to `userId`
 * or a linked household member of `userId`.
 */
export async function findAccessibleAccount(
  userId: string,
  accountId: string
): Promise<AccessibleFinancialAccount | null> {
  const account = await db.query.financialAccounts.findFirst({
    where: and(eq(financialAccounts.id, accountId), eq(financialAccounts.isDeleted, false)),
  })
  if (!account) return null

  if (account.userId === userId) {
    return {
      ...account,
      isFamilyAccount: false,
      isReadOnly: false,
      ownerId: null,
      ownerName: null,
      ownerColor: null,
    }
  }

  const linkedOwner = await db.query.owners.findFirst({
    where: and(eq(owners.userId, userId), eq(owners.linkedUserId, account.userId)),
    columns: { id: true, name: true, color: true },
  })
  if (!linkedOwner) return null

  return {
    ...account,
    isFamilyAccount: true,
    isReadOnly: true,
    ownerId: linkedOwner.id,
    ownerName: linkedOwner.name,
    ownerColor: linkedOwner.color,
  }
}
