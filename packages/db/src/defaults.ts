import { and, eq, inArray, isNull } from 'drizzle-orm'
import {
  db,
  households,
  householdMembers,
  categories,
  merchants,
  categorizationRules,
  transactions,
  invoices,
  invoiceItems,
} from './index.js'

export type Executor = Pick<typeof db, 'query' | 'select' | 'insert' | 'update' | 'delete'>

const DEFAULT_CATEGORIES = [
  { name: 'Food & Dining', icon: '🍔', color: '#f43f5e', type: 'expense' },
  { name: 'Transport', icon: '🚗', color: '#3b82f6', type: 'expense' },
  { name: 'Shopping', icon: '🛍️', color: '#eab308', type: 'expense' },
  { name: 'Entertainment', icon: '🍿', color: '#a855f7', type: 'expense' },
  { name: 'Utilities', icon: '⚡', color: '#06b6d4', type: 'expense' },
  { name: 'Health', icon: '⚕️', color: '#10b981', type: 'expense' },
  { name: 'Travel', icon: '✈️', color: '#f97316', type: 'expense' },
  { name: 'Investments', icon: '📈', color: '#10b981', type: 'investment' },
  { name: 'Income', icon: '💰', color: '#84cc16', type: 'income' },
  { name: 'Transfers', icon: '🔄', color: '#64748b', type: 'transfer' },
  { name: 'Subscriptions', icon: '📅', color: '#ec4899', type: 'expense' },
] as const

type DefaultCategoryName = (typeof DEFAULT_CATEGORIES)[number]['name']

/** "description contains X" rules, in priority order within each category */
const DEFAULT_RULES: Array<{ category: DefaultCategoryName; priority: number; matches: string[] }> = [
  {
    category: 'Food & Dining',
    priority: 1100,
    matches: ['SWIGGY', 'ZOMATO', 'UBER EATS', 'DOMINOS', 'PIZZA', 'KFC', 'MC DONALD', 'BURGER KING'],
  },
  { category: 'Transport', priority: 1200, matches: ['UBER', 'OLA', 'RAPIDO', 'METRO'] },
  { category: 'Shopping', priority: 1300, matches: ['AMAZON', 'FLIPKART', 'MYNTRA'] },
  {
    category: 'Subscriptions',
    priority: 1400,
    matches: ['NETFLIX', 'SPOTIFY', 'DISNEY', 'HOTSTAR', 'PRIME VIDEO', 'YOUTUBE', 'APPLE', 'GITHUB'],
  },
  { category: 'Income', priority: 1500, matches: ['SALARY', 'NEFT CR', 'IMPS CR', 'INTEREST', 'DIVIDEND'] },
  { category: 'Transfers', priority: 1600, matches: ['ATM WDL', 'ATM WITHDRAWAL'] },
]

/**
 * Gives a new household its own copy of the default categories and rules, which it is
 * free to edit or delete. `source: 'system'` only marks a rule as shipped by default,
 * so that the household's own rules run first.
 */
export async function seedHouseholdDefaults(householdId: string, userId: string, tx: Executor) {
  // A database that still has shared rows gets its copies from convertSharedDefaults instead
  if (await tx.query.categories.findFirst({ where: isNull(categories.userId) })) return

  const created = await tx
    .insert(categories)
    .values(DEFAULT_CATEGORIES.map((category) => ({ ...category, householdId, userId, isSystem: true })))
    .returning()
  const categoryIds = new Map(created.map((category) => [category.name, category.id]))

  await tx.insert(categorizationRules).values(
    DEFAULT_RULES.flatMap(({ category, priority, matches }) =>
      matches.map((matchValue, index) => ({
        householdId,
        userId,
        matchField: 'description' as const,
        matchType: 'contains' as const,
        matchValue,
        categoryId: categoryIds.get(category)!,
        priority: priority + index,
        source: 'system' as const,
      }))
    )
  )
}

/**
 * Upgrades a database whose categories and rules were shared by everyone: each household
 * gets its own copies, its data is pointed at them and the shared rows are deleted.
 * Safe to repeat.
 */
export async function convertSharedDefaults() {
  await db.transaction(async (tx) => {
    const sharedCategories = await tx.query.categories.findMany({ where: isNull(categories.userId) })
    const sharedRules = await tx.query.categorizationRules.findMany({
      where: isNull(categorizationRules.userId),
    })

    for (const household of await tx.query.households.findMany()) {
      if (sharedCategories.length === 0 && sharedRules.length === 0) break

      const members = await tx.query.householdMembers.findMany({
        where: eq(householdMembers.householdId, household.id),
      })
      const keeper = members.find((m) => m.role === 'admin') ?? members[0]
      if (!keeper) continue

      const householdId = household.id
      const userId = keeper.userId
      const own = await tx.query.categories.findMany({ where: eq(categories.householdId, householdId) })
      const copies = new Map<string, string>()

      for (const { id, name, type, icon, color } of sharedCategories) {
        let copyId = own.find((c) => c.isSystem && c.name === name)?.id
        if (!copyId) {
          const [copy] = await tx
            .insert(categories)
            .values({ householdId, userId, name, type, icon, color, isSystem: true })
            .returning()
          copyId = copy!.id
        }
        copies.set(id, copyId)
      }

      const householdInvoices = tx
        .select({ id: invoices.id })
        .from(invoices)
        .where(eq(invoices.householdId, householdId))

      for (const shared of sharedCategories) {
        const from = shared.id
        const to = copies.get(from)!
        await tx
          .update(transactions)
          .set({ categoryId: to })
          .where(and(eq(transactions.householdId, householdId), eq(transactions.categoryId, from)))
        await tx
          .update(invoiceItems)
          .set({ categoryId: to })
          .where(and(inArray(invoiceItems.invoiceId, householdInvoices), eq(invoiceItems.categoryId, from)))
        await tx
          .update(categorizationRules)
          .set({ categoryId: to })
          .where(and(eq(categorizationRules.householdId, householdId), eq(categorizationRules.categoryId, from)))
        await tx
          .update(merchants)
          .set({ defaultCategoryId: to })
          .where(and(eq(merchants.householdId, householdId), eq(merchants.defaultCategoryId, from)))
        await tx
          .update(categories)
          .set({ parentId: to })
          .where(and(eq(categories.householdId, householdId), eq(categories.parentId, from)))
        if (shared.parentId) {
          await tx.update(categories).set({ parentId: copies.get(shared.parentId) }).where(eq(categories.id, to))
        }
      }

      for (const rule of sharedRules) {
        // Anyone could repoint a shared rule at their own category; only they keep that one
        const categoryId = copies.get(rule.categoryId) ?? own.find((c) => c.id === rule.categoryId)?.id
        if (!categoryId) continue
        const { matchField, matchType, matchValue, priority, isActive } = rule
        await tx.insert(categorizationRules).values({
          householdId,
          userId,
          matchField,
          matchType,
          matchValue,
          priority,
          isActive,
          categoryId,
          source: 'system',
        })
      }
    }

    // Shared merchants were never used to categorize, so they are not copied
    await tx.delete(merchants).where(isNull(merchants.userId))
    await tx.delete(categorizationRules).where(isNull(categorizationRules.userId))
    await tx.delete(categories).where(isNull(categories.userId))
  })
}
