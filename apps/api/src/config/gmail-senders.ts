/**
 * Bank and card statement sender emails or domain patterns used to narrow
 * the Gmail search query (`from:(...)`).
 *
 * Add exact email addresses (e.g. `estatement@icicibank.com`) or domains
 * (e.g. `hdfcbank.net`, `icicibank.com`).
 * You can also append extra comma-separated patterns via `GMAIL_FROM_FILTERS`.
 */
export const STATEMENT_FROM_FILTERS: string[] = [
  'hdfcbank.net',
  'hdfcbank.com',
  'icicibank.com',
  'icici.bank.in',
  'hdfcbank.bank.in',
  'axis.bank.in',
  'alerts.sbi.bank.in'
]

/**
 * Returns the deduplicated list of `from:` email/domain filters for Gmail statement scans.
 */
export function getStatementFromFilters(): string[] {
  const extra = (process.env['GMAIL_FROM_FILTERS'] ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)

  return Array.from(new Set([...STATEMENT_FROM_FILTERS, ...extra]))
}

/**
 * Builds the Gmail search query for a given `[afterStr, beforeStr)` date window.
 */
export function buildStatementSearchQuery(afterStr: string, beforeStr: string): string {
  const parts = ['Statement', 'has:attachment', 'filename:pdf']
  const fromFilters = getStatementFromFilters()
  if (fromFilters.length > 0) {
    parts.push(`from:(${fromFilters.join(' OR ')})`)
  }
  parts.push(`after:${afterStr}`, `before:${beforeStr}`)
  return parts.join(' ')
}
