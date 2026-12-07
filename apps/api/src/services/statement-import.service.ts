import { createHash } from 'node:crypto'
import { db, statements, transactions, categories, categorizationRules, merchants } from '@momoney/db'
import { eq, and, isNull, or } from 'drizzle-orm'
import type { ParsedTransaction } from '@momoney/parsers'
import { categorize, getDefaultMerchants } from '@momoney/rules-engine'

export function computeDedupHash(
  accountId: string,
  date: Date,
  amount: number,
  description: string,
  type?: 'debit' | 'credit'
): string {
  const signedAmount = type === 'credit' ? -Math.abs(amount) : Math.abs(amount)
  const key = `${accountId}|${date.toISOString()}|${signedAmount.toFixed(2)}|${description.slice(0, 50)}`
  return createHash('sha256').update(key).digest('hex')
}

/** Formats a Date as YYYY-MM-01 in local calendar month. */
export function toStatementMonth(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-01`
}

export interface ImportStatementParams {
  userId: string
  accountId: string
  bankId: string
  parsedTxns: ParsedTransaction[]
  providedStatementMonth?: string
}

export interface ImportStatementResult {
  statementId: string
  statementMonth: string
  parsedCount: number
  importedCount: number
  duplicatesSkipped: number
}

/**
 * Categorizes, deduplicates, and imports parsed transactions into a statement record.
 * When `providedStatementMonth` is omitted, auto-tags `statementMonth` to the month of
 * the latest transaction in `parsedTxns`.
 */
export async function importParsedStatement(params: ImportStatementParams): Promise<ImportStatementResult> {
  const { userId, accountId, bankId, parsedTxns, providedStatementMonth } = params
  const parsedCount = parsedTxns.length

  const [allCategories, allRules, userMerchants] = await Promise.all([
    db.query.categories.findMany({
      where: or(eq(categories.userId, userId), isNull(categories.userId)),
    }),
    db.query.categorizationRules.findMany({
      where: or(eq(categorizationRules.userId, userId), isNull(categorizationRules.userId)),
      orderBy: (table, { asc, desc }) => [desc(table.source), asc(table.priority)],
    }),
    db.query.merchants.findMany({
      where: and(eq(merchants.userId, userId), eq(merchants.isSystem, false)),
    }),
  ])

  const categoryMap = new Map(
    allCategories.map((cat) => [cat.id, { id: cat.id, name: cat.name, color: cat.color }])
  )

  const withHashes = parsedTxns.map((txn) => ({
    ...txn,
    amount: Math.abs(txn.amount),
    dedupHash: computeDedupHash(accountId, txn.date, txn.amount, txn.description, txn.type),
  }))

  let statementMonth: string
  if (providedStatementMonth) {
    statementMonth = providedStatementMonth
  } else {
    const latestDate = withHashes.reduce(
      (max, t) => (t.date.getTime() > max.getTime() ? t.date : max),
      withHashes[0]!.date
    )
    statementMonth = toStatementMonth(latestDate)
  }

  let importedCount = 0
  let duplicatesSkipped = 0
  let statementId = ''

  await db.transaction(async (tx) => {
    const [stmt] = await tx
      .insert(statements)
      .values({
        userId,
        accountId,
        bankId,
        statementMonth,
        parsedCount,
        importedCount: 0,
        duplicatesSkipped: 0,
      })
      .returning()

    statementId = stmt!.id

    const mappedRules = allRules.map((r) => ({
      id: r.id,
      userId: r.userId,
      matchField: r.matchField,
      matchType: r.matchType,
      matchValue: r.matchValue,
      categoryId: r.categoryId,
      priority: r.priority,
      source: r.source,
      isActive: r.isActive,
    }))
    const mappedCategories = Array.from(categoryMap.values())
    const mappedMerchants = userMerchants.map((m) => ({
      id: m.id,
      userId: m.userId,
      rawPatterns: m.rawPatterns,
      normalizedName: m.normalizedName,
      defaultCategoryId: m.defaultCategoryId,
      isSystem: m.isSystem,
    }))
    const defaultMerchants = getDefaultMerchants()

    for (const txnData of withHashes) {
      try {
        const categorizationResult = categorize(
          {
            date: txnData.date,
            description: txnData.description,
            amount: txnData.amount,
            type: txnData.type,
          },
          mappedRules,
          mappedCategories,
          mappedMerchants,
          defaultMerchants
        )

        const [inserted] = await tx
          .insert(transactions)
          .values({
            userId,
            accountId,
            statementId: stmt!.id,
            date: txnData.date,
            description: txnData.description,
            merchant: null,
            amount: Math.abs(txnData.amount).toFixed(2),
            type: txnData.type,
            categoryId: categorizationResult.categoryId || null,
            dedupHash: txnData.dedupHash,
          })
          .onConflictDoNothing({ target: transactions.dedupHash })
          .returning()

        if (inserted) {
          importedCount++
        } else {
          duplicatesSkipped++
        }
      } catch (err) {
        console.error('Failed to insert transaction:', err)
        duplicatesSkipped++
      }
    }

    await tx
      .update(statements)
      .set({ importedCount, duplicatesSkipped })
      .where(eq(statements.id, stmt!.id))
  })

  return {
    statementId,
    statementMonth,
    parsedCount,
    importedCount,
    duplicatesSkipped,
  }
}
