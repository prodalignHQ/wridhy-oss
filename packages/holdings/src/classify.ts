/** Net Worth's three-way tag for a fund, guessed from its name. The user can change it afterwards. */
export type FundTag = 'equity' | 'debt' | 'mixed'

const DEBT = /\b(liquid|money market|overnight|debt|gilt|bond|income|short (term|duration)|ultra short|low duration|corporate|banking (and|&) psu|floating|credit risk|dynamic bond|treasury)\b/i
const MIXED = /\b(hybrid|balanced|arbitrage|multi[- ]asset|life ?cycle|equity savings|asset allocat|retirement|children)\b/i

export function guessFundTag(name: string): FundTag {
  if (MIXED.test(name)) return 'mixed'
  if (DEBT.test(name)) return 'debt'
  return 'equity'
}

/** The `category` the mutual fund form uses. */
export function categoryForTag(tag: FundTag): 'Equity' | 'Debt' | 'Hybrid' {
  return tag === 'debt' ? 'Debt' : tag === 'mixed' ? 'Hybrid' : 'Equity'
}
