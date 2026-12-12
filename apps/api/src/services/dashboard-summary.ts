import type { DashboardSummary } from '@wridhy/types'

export interface SummaryRow {
  accountId: string
  date: Date
  type: 'debit' | 'credit'
  categoryType: string
  categoryId: string | null
  categoryName: string | null
  categoryColor: string | null
  amount: string
}

export interface SummaryAccount {
  id: string
  name: string
  lastDate: Date | null
}

const TREND_MONTHS = 6

/**
 * Narrows rows to one member's part of each transaction.
 * Transactions with no owner assigned count in full for the default owner,
 * the same way net worth treats unassigned assets.
 */
export function applyOwnerShare<T extends { id: string; amount: string }>(
  rows: T[],
  shares: { transactionId: string; ownerId: string; amount: string }[],
  ownerId: string,
  isDefaultOwner: boolean
): T[] {
  const assigned = new Set(shares.map((s) => s.transactionId))
  const mine = new Map(shares.filter((s) => s.ownerId === ownerId).map((s) => [s.transactionId, s.amount]))

  return rows.flatMap((row) => {
    const share = mine.get(row.id)
    if (share !== undefined) return [{ ...row, amount: share }]
    return isDefaultOwner && !assigned.has(row.id) ? [row] : []
  })
}

/** Shifts a YYYY-MM string by a number of months. */
export function shiftMonth(month: string, by: number): string {
  const [year, mo] = month.split('-').map(Number)
  return new Date(Date.UTC(year!, mo! - 1 + by, 1)).toISOString().slice(0, 7)
}

function daysIn(month: string): number {
  const [year, mo] = month.split('-').map(Number)
  return new Date(Date.UTC(year!, mo!, 0)).getUTCDate()
}

const isUncategorized = (r: SummaryRow) =>
  r.categoryId === null || r.categoryName?.toLowerCase() === 'uncategorized'

function totals(rows: SummaryRow[]) {
  let spend = 0
  let income = 0
  let investments = 0
  for (const r of rows) {
    if (r.categoryType === 'transfer') continue
    const amount = Math.abs(parseFloat(r.amount))
    if (r.type === 'debit') {
      if (r.categoryType === 'investment') investments += amount
      else spend += amount
    } else if (r.categoryType === 'investment') investments -= amount
    else if (r.categoryType === 'expense') spend -= amount // refunds
    else income += amount
  }
  return { spend: Math.max(0, spend), income, investments }
}

/** Net spend per expense category. */
function byCategory(rows: SummaryRow[]) {
  const map = new Map<string, { id: string; name: string; color: string; amount: number }>()
  for (const r of rows) {
    if (r.categoryType !== 'expense') continue
    const id = r.categoryId ?? 'uncategorized'
    const entry = map.get(id) ?? {
      id,
      name: r.categoryName ?? 'Uncategorized',
      color: r.categoryColor ?? '#71717a',
      amount: 0,
    }
    const amount = parseFloat(r.amount)
    if (r.type === 'debit') entry.amount += amount
    else if (!isUncategorized(r)) entry.amount -= amount
    map.set(id, entry)
  }
  return map
}

/**
 * Builds the dashboard figures for `month` (YYYY-MM).
 * `rows` must cover the six months ending with `month`.
 *
 * The comparison with the previous month is like-for-like per account: if an
 * account only has data up to the 8th of the selected month, only the first
 * 8 days of its previous month count.
 */
export function buildDashboardSummary(
  rows: SummaryRow[],
  accounts: SummaryAccount[],
  month: string
): DashboardSummary {
  const monthOf = (d: Date) => d.toISOString().slice(0, 7)
  const inMonth = (m: string) => rows.filter((r) => monthOf(r.date) === m)

  const current = inMonth(month)
  const previousMonth = shiftMonth(month, -1)

  // Last day of the selected month that each account has data for (0 = none)
  const coveredDay = new Map<string, number>()
  for (const a of accounts) {
    const last = a.lastDate ? monthOf(a.lastDate) : null
    let day = 0
    if (last && last > month) day = daysIn(month)
    else if (last === month) day = a.lastDate!.getUTCDate()
    coveredDay.set(a.id, day)
  }

  const previous = inMonth(previousMonth).filter((r) => {
    const covered = coveredDay.get(r.accountId) ?? 0
    if (covered === 0) return false
    return covered >= daysIn(month) || r.date.getUTCDate() <= covered
  })

  const now = totals(current)
  const before = totals(previous)
  const hasComparison = before.spend > 0

  const nowCategories = byCategory(current)
  const beforeCategories = byCategory(previous)

  const categories = [...nowCategories.values()]
    .filter((c) => c.amount > 0)
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 5)
    .map((c) => ({
      ...c,
      percentage: now.spend > 0 ? (c.amount / now.spend) * 100 : 0,
      diff: hasComparison ? c.amount - Math.max(0, beforeCategories.get(c.id)?.amount ?? 0) : null,
    }))

  const movers = hasComparison
    ? [...new Set([...nowCategories.keys(), ...beforeCategories.keys()])]
        .map((id) => ({
          id,
          name: (nowCategories.get(id) ?? beforeCategories.get(id))!.name,
          diff:
            Math.max(0, nowCategories.get(id)?.amount ?? 0) -
            Math.max(0, beforeCategories.get(id)?.amount ?? 0),
        }))
        .filter((m) => Math.abs(m.diff) >= 1)
        .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))
        .slice(0, 3)
    : []

  const covered = accounts.map((a) => coveredDay.get(a.id)!)

  return {
    totalSpend: now.spend,
    totalIncome: now.income,
    totalInvestments: now.investments,
    netFlow: now.income - now.spend - now.investments,
    uncategorizedCount: current.filter((r) => r.categoryType === 'expense' && isUncategorized(r)).length,
    trend: Array.from({ length: TREND_MONTHS }, (_, i) => {
      const m = shiftMonth(month, i - TREND_MONTHS + 1)
      const { spend, income } = totals(inMonth(m))
      return { month: m, spend, income }
    }),
    comparison: hasComparison
      ? {
          previousMonth,
          diff: now.spend - before.spend,
          sameDays: covered.some((d) => d > 0 && d < daysIn(month)),
          excludedAccounts: accounts.filter((a) => coveredDay.get(a.id) === 0).map((a) => a.name),
        }
      : null,
    categories,
    movers,
    accounts: accounts.map((a) => ({
      id: a.id,
      name: a.name,
      lastDate: a.lastDate ? a.lastDate.toISOString().slice(0, 10) : null,
    })),
  }
}
