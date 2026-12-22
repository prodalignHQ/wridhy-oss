import { createHash } from 'node:crypto'
import {
  db,
  statements,
  transactions,
  categories,
  categorizationRules,
  merchants,
  type SkippedTransactionDetail,
} from '@wridhy/db'
import { eq, and } from 'drizzle-orm'
import type { ParsedTransaction } from '@wridhy/parsers'
import { categorize, getDefaultMerchants } from '@wridhy/rules-engine'

export function computeDedupHash(
  accountId: string,
  date: Date,
  amount: number,
  description: string,
  type?: 'debit' | 'credit',
  occurrenceIndex = 0
): string {
  const signedAmount = type === 'credit' ? -Math.abs(amount) : Math.abs(amount)
  const baseKey = `${accountId}|${date.toISOString()}|${signedAmount.toFixed(2)}|${description}`
  const key = occurrenceIndex > 0 ? `${baseKey}|#${occurrenceIndex}` : baseKey
  return createHash('sha256').update(key).digest('hex')
}

/** Formats a Date as YYYY-MM-01 in local calendar month. */
export function toStatementMonth(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-01`
}

export interface ImportStatementParams {
  /** The member doing the import */
  userId: string
  householdId: string
  accountId: string
  bankId: string
  parsedTxns: ParsedTransaction[]
  providedStatementMonth?: string
  source?: 'gmail' | 'manual'
  fileName?: string
}

export interface ImportStatementResult {
  statementId: string
  statementMonth: string
  parsedCount: number
  importedCount: number
  duplicatesSkipped: number
  skippedTransactions: SkippedTransactionDetail[]
  /** First and last transaction dates in the file (YYYY-MM-DD), for follow-up work such as order enrichment */
  dateRange: { from: string; to: string }
}

const toLocalDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/**
 * Categorizes, deduplicates, and imports parsed transactions into a statement record.
 * When `providedStatementMonth` is omitted, auto-tags `statementMonth` to the month of
 * the latest transaction in `parsedTxns`.
 */
export async function importParsedStatement(params: ImportStatementParams): Promise<ImportStatementResult> {
  const { userId, householdId, accountId, bankId, parsedTxns, providedStatementMonth, source, fileName } = params
  const parsedCount = parsedTxns.length

  const [allCategories, allRules, userMerchants] = await Promise.all([
    db.query.categories.findMany({
      where: eq(categories.householdId, householdId),
    }),
    db.query.categorizationRules.findMany({
      where: eq(categorizationRules.householdId, householdId),
      orderBy: (table, { asc, desc }) => [desc(table.source), asc(table.priority)],
    }),
    db.query.merchants.findMany({
      where: and(eq(merchants.householdId, householdId), eq(merchants.isSystem, false)),
    }),
  ])

  const categoryMap = new Map(
    allCategories.map((cat) => [cat.id, { id: cat.id, name: cat.name, color: cat.color }])
  )

  const seenCounts = new Map<string, number>()
  const withHashes = parsedTxns.map((txn) => {
    const signedAmount = txn.type === 'credit' ? -Math.abs(txn.amount) : Math.abs(txn.amount)
    const baseKey = `${accountId}|${txn.date.toISOString()}|${signedAmount.toFixed(2)}|${txn.description}`
    const occurrenceIndex = seenCounts.get(baseKey) ?? 0
    seenCounts.set(baseKey, occurrenceIndex + 1)

    return {
      ...txn,
      amount: Math.abs(txn.amount),
      dedupHash: computeDedupHash(accountId, txn.date, txn.amount, txn.description, txn.type, occurrenceIndex),
    }
  })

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
  const skippedTransactions: SkippedTransactionDetail[] = []

  await db.transaction(async (tx) => {
    const [stmt] = await tx
      .insert(statements)
      .values({
        userId,
        householdId,
        accountId,
        bankId,
        statementMonth,
        parsedCount,
        importedCount: 0,
        duplicatesSkipped: 0,
        source: source ?? null,
        fileName: fileName ?? null,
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
            householdId,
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
          const existing = await tx.query.transactions.findFirst({
            where: eq(transactions.dedupHash, txnData.dedupHash),
            columns: { id: true, statementId: true },
          })
          const reason =
            existing?.statementId === stmt!.id
              ? 'Duplicate of an earlier transaction in this same statement'
              : 'Duplicate transaction already imported for this account'
          skippedTransactions.push({
            date: txnData.date.toISOString(),
            description: txnData.description,
            amount: Math.abs(txnData.amount),
            type: txnData.type,
            reason,
          })
        }
      } catch (err) {
        console.error('Failed to insert transaction:', err)
        duplicatesSkipped++
        skippedTransactions.push({
          date: txnData.date.toISOString(),
          description: txnData.description,
          amount: Math.abs(txnData.amount),
          type: txnData.type,
          reason: err instanceof Error ? `Insert error: ${err.message}` : 'Failed to insert transaction',
        })
      }
    }

    await tx
      .update(statements)
      .set({ importedCount, duplicatesSkipped, skippedTransactions })
      .where(eq(statements.id, stmt!.id))
  })

  return {
    statementId,
    statementMonth,
    parsedCount,
    importedCount,
    duplicatesSkipped,
    skippedTransactions,
    dateRange: {
      from: toLocalDay(new Date(Math.min(...parsedTxns.map((t) => t.date.getTime())))),
      to: toLocalDay(new Date(Math.max(...parsedTxns.map((t) => t.date.getTime())))),
    },
  }
}
