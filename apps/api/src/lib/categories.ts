import { db, categories } from '@wridhy/db'
import { and, eq } from 'drizzle-orm'

export function findCategory(householdId: string, categoryId: string) {
  return db.query.categories.findFirst({
    where: and(eq(categories.id, categoryId), eq(categories.householdId, householdId)),
  })
}

export const CATEGORY_NOT_FOUND = {
  success: false as const,
  error: { code: 'BAD_REQUEST', message: 'Category not found' },
}
