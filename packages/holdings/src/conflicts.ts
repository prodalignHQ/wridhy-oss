import { getHoldingsProvider } from './registry.js'

export interface HoldingsConflict {
  assetClass: string
  /** The source that reports everything under the PAN */
  allSource: string
  /** The one it would be counted twice with */
  other: string
  message: string
}

/**
 * Sources of one asset class that cannot be turned on together.
 *
 * A source with `coverage: 'all'` (a CAS) reports what is held under the PAN at every broker
 * and fund house, so any other source of that class would report the same holdings again, and
 * the two can disagree on units or price. Sources with `coverage: 'account'` (one broker each)
 * do not overlap each other and may be combined: the app adds them up.
 *
 * Returns the first conflict found, or null. Unknown ids are ignored.
 */
export function findHoldingsConflict(enabledIds: readonly string[]): HoldingsConflict | null {
  const chosen = Array.from(new Set(enabledIds)).flatMap((id) => {
    const p = getHoldingsProvider(id)
    return p ? [p] : []
  })
  for (const all of chosen.filter((p) => p.coverage === 'all')) {
    const other = chosen.find((p) => p !== all && p.assetClass === all.assetClass)
    if (other) {
      const what = all.assetClass === 'mutual_fund' ? 'mutual funds' : 'stocks'
      return {
        assetClass: all.assetClass,
        allSource: all.id,
        other: other.id,
        message:
          `${all.displayName} already reports all your ${what}, so it cannot be combined with ` +
          `${other.displayName}: the same holdings could be counted twice, or the two could disagree. ` +
          `Turn one of them off.`,
      }
    }
  }
  return null
}
