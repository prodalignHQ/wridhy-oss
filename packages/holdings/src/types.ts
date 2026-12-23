// A "holdings source" tells the app what a household owns right now (units, value,
// amount invested), as opposed to an enrichment provider, which explains one payment.
// The app turns a source's holdings into rows of Net Worth.

export type HoldingAssetClass = 'mutual_fund' | 'stock'

/**
 * How much of an asset class one source reports.
 *
 * - `all`: everything held under the investor's PAN, whichever broker or fund house holds it
 *   (a CAS). It already includes what any broker would report, so it cannot be combined with
 *   another source of the same asset class: the two would count the same holdings twice, or
 *   disagree about them.
 * - `account`: one platform's own account (a broker's API). Several of these can be turned on
 *   together, and the app adds them up. Its holdings carry `account` so two brokers holding
 *   the same scrip stay two rows.
 */
export type HoldingCoverage = 'all' | 'account'

export interface ParsedHolding {
  assetClass: HoldingAssetClass
  name: string
  /** ISIN, e.g. `INF879O01027`. The most reliable identity of a scheme or a share */
  isin: string
  /** Mutual funds: the folio number. Two folios can hold the same scheme */
  folio: string | null
  /** The AMC's or exchange's own code for it, when the source states one */
  schemeCode: string | null
  /** Broker accounts only: which account holds it, e.g. `zerodha:AB1234`. Null for a PAN-wide source */
  account: string | null
  units: number
  /** Price of one unit on `asOf` */
  nav: number
  /** What was put in, in rupees. Null when the source does not say */
  invested: number | null
  /** What it is worth on `asOf`, in rupees */
  value: number
}

export interface HoldingsStatement {
  /** The day the values are as of */
  asOf: Date
  holderName: string | null
  holdings: ParsedHolding[]
}

export interface CredentialField {
  readonly key: string
  readonly label: string
  readonly secret?: boolean
  readonly help?: string
  readonly optional?: boolean
}

/** The mailbox message holdings are read from: a sender, a subject start and a PDF attachment. */
export interface GmailHoldingsSource {
  readonly type: 'gmail'
  /** Exact sender address, e.g. `eCAS@cdslstatement.com` */
  readonly sender: string
  /** The subject must begin with this (case-insensitive) */
  readonly subjectPrefix: string
}

export interface HoldingsProvider {
  /** Stable id stored in the household's opt-in list */
  readonly id: string
  readonly displayName: string
  readonly description: string
  readonly assetClass: HoldingAssetClass
  readonly coverage: HoldingCoverage
  readonly source: GmailHoldingsSource
  /** What the household has to type in once. The PDF password comes from here */
  readonly credentials: readonly CredentialField[]
  /** Returns a message when the values are not acceptable, else null */
  validateCredentials(values: Readonly<Record<string, string>>): string | null
  /**
   * Reads one attachment. Throws `HoldingsPasswordError` when the PDF refuses the password and
   * `HoldingsParseError` when it is not a statement this provider understands.
   */
  parse(file: Uint8Array, credentials: Readonly<Record<string, string>>): Promise<HoldingsStatement>
}

export class HoldingsPasswordError extends Error {
  constructor(message = 'The PDF refused the password.') {
    super(message)
    this.name = 'HoldingsPasswordError'
  }
}

export class HoldingsParseError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'HoldingsParseError'
  }
}
