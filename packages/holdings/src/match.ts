import type { ParsedHolding } from './types.js'

/** What the matcher needs to know about a row that is already in Net Worth. */
export interface ExistingHolding {
  id: string
  name: string
  metadata: Record<string, unknown>
}

export type MatchedBy = 'isin+folio' | 'folio+name' | 'isin' | 'symbol' | 'name'

export interface HoldingMatch<T extends ExistingHolding> {
  holding: ParsedHolding
  existing: T | null
  by: MatchedBy | null
}

const NOISE = new Set(['direct', 'plan', 'growth', 'option', 'fund', 'scheme', 'the', 'of', 'and', 'regular', 'idcw', 'formerly'])

function nameTokens(name: string): Set<string> {
  return new Set(
    name
      .toLowerCase()
      .replace(/\(.*?\)/g, ' ') // "(formerly …)" is a past name
      .replace(/[^a-z0-9]+/g, ' ')
      .split(' ')
      .filter((t) => t && !NOISE.has(t))
  )
}

/** Share of the longer name's words that the other has too: 1 when they say the same. */
function nameScore(a: string, b: string): number {
  const ta = nameTokens(a)
  const tb = nameTokens(b)
  let common = 0
  for (const t of ta) if (tb.has(t)) common++
  // "SBI" alone fits every SBI fund
  if (common < 2) return 0
  return common / Math.max(ta.size, tb.size)
}

const normFolio = (f: unknown) => (typeof f === 'string' ? f.replace(/\s+/g, '').toUpperCase() : '')
const isinOf = (m: Record<string, unknown>) => (typeof m['isin'] === 'string' ? (m['isin'] as string).toUpperCase() : '')
/** The folio without its check digit: `5629380/45` and `5629380` are the same folio. */
const folioRoot = (f: string) => f.split('/')[0]!

function sameFolio(a: string, b: string) {
  return Boolean(a) && Boolean(b) && (a === b || folioRoot(a) === folioRoot(b))
}

const accountOf = (m: Record<string, unknown>) => (typeof m['account'] === 'string' ? (m['account'] as string) : '')

/**
 * A row synced from one broker account is never another account's holding: the same scrip at two
 * brokers is two rows. A row with no account (typed in by hand, or from a PAN-wide source) can
 * be taken over by whichever account claims it first.
 */
function sameAccount(e: ExistingHolding, h: ParsedHolding) {
  const a = accountOf(e.metadata)
  return !a || !h.account || a === h.account
}

// "SBI Nifty Next 50" against "SBI Nifty 50" scores 0.8: two different funds
const NAME_MATCH_MIN = 0.85

/**
 * Pairs each holding with the row in Net Worth it describes, or none. Each row is used for at
 * most one holding. Evidence is tried from strongest to weakest, over all holdings at once so a
 * weak match never takes a row a stronger one needs:
 *
 *   1. same ISIN and same folio
 *   2. same folio and a similar name (one folio can hold several schemes)
 *   3. same ISIN, when exactly one unclaimed row carries it and it names no other folio
 *   4. a very similar name, for rows typed in by hand with no ISIN or folio
 *
 * A name that fits two rows equally well matches neither: adding a row is safer than
 * overwriting the wrong one.
 */
export function matchHoldings<T extends ExistingHolding>(
  holdings: readonly ParsedHolding[],
  existing: readonly T[]
): Array<HoldingMatch<T>> {
  const results: Array<HoldingMatch<T>> = holdings.map((holding) => ({ holding, existing: null, by: null }))
  const claimed = new Set<string>()
  const open = (r: HoldingMatch<T>) => r.existing === null

  const assign = (r: HoldingMatch<T>, row: T, by: MatchedBy) => {
    r.existing = row
    r.by = by
    claimed.add(row.id)
  }

  // 1. ISIN + folio
  for (const r of results) {
    const folio = normFolio(r.holding.folio)
    const row = existing.find(
      (e) => !claimed.has(e.id) && sameAccount(e, r.holding) && isinOf(e.metadata) === r.holding.isin && normFolio(e.metadata['folioNumber']) === folio && folio !== ''
    )
    if (row) assign(r, row, 'isin+folio')
  }

  // 2. folio + name
  for (const r of results.filter(open)) {
    const folio = normFolio(r.holding.folio)
    if (!folio) continue
    const scored = existing
      .filter((e) => !claimed.has(e.id) && sameAccount(e, r.holding) && sameFolio(normFolio(e.metadata['folioNumber']), folio))
      .map((e) => ({ e, s: nameScore(e.name, r.holding.name) }))
      .filter((x) => x.s >= NAME_MATCH_MIN)
      .sort((a, b) => b.s - a.s)
    if (scored.length > 0 && (scored.length === 1 || scored[0]!.s > scored[1]!.s)) assign(r, scored[0]!.e, 'folio+name')
  }

  // 3. ISIN alone
  for (const r of results.filter(open)) {
    const rows = existing.filter((e) => !claimed.has(e.id) && sameAccount(e, r.holding) && isinOf(e.metadata) === r.holding.isin)
    const hereRows = rows.filter((e) => {
      const f = normFolio(e.metadata['folioNumber'])
      return f === '' || sameFolio(f, normFolio(r.holding.folio))
    })
    if (hereRows.length === 1) assign(r, hereRows[0]!, 'isin')
  }

  // 3b. A stock's trading symbol (`INFY`), for rows typed in by hand under the symbol or the
  // symbol saved on an earlier sync. Only when exactly one row says so.
  for (const r of results.filter(open)) {
    const code = r.holding.assetClass === 'stock' ? (r.holding.schemeCode ?? '').toUpperCase() : ''
    if (!code) continue
    const rows = existing.filter((e) => {
      if (claimed.has(e.id) || !sameAccount(e, r.holding)) return false
      const otherIsin = isinOf(e.metadata)
      if (otherIsin && otherIsin !== r.holding.isin) return false
      const saved = typeof e.metadata['schemeCode'] === 'string' ? (e.metadata['schemeCode'] as string).toUpperCase() : ''
      return saved === code || e.name.trim().toUpperCase() === code
    })
    if (rows.length === 1) assign(r, rows[0]!, 'symbol')
  }

  // 4. name
  for (const r of results.filter(open)) {
    const scored = existing
      .filter((e) => {
        if (claimed.has(e.id) || !sameAccount(e, r.holding)) return false
        // A row that already names an ISIN or a folio of its own is some other holding
        const otherIsin = isinOf(e.metadata)
        if (otherIsin && otherIsin !== r.holding.isin) return false
        const f = normFolio(e.metadata['folioNumber'])
        if (f && r.holding.folio && !sameFolio(f, normFolio(r.holding.folio))) return false
        return true
      })
      .map((e) => ({ e, s: nameScore(e.name, r.holding.name) }))
      .filter((x) => x.s >= NAME_MATCH_MIN)
      .sort((a, b) => b.s - a.s)
    if (scored.length > 0 && (scored.length === 1 || scored[0]!.s > scored[1]!.s)) assign(r, scored[0]!.e, 'name')
  }

  return results
}
