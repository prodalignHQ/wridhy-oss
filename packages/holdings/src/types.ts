// A "holdings source" tells the app what a household owns right now (units, value,
// amount invested), as opposed to an enrichment provider, which explains one payment.
// The app turns a source's holdings into rows of Net Worth.
//
// A provider owns its whole flow: what it asks the person for, where it reads from (a PDF in
// the mailbox, a broker's API), how it logs in, and what it says about itself on screen. The
// app only runs `sync` for each person and writes what comes back, so it knows no source by name.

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

/**
 * One thing the person fills in during setup. Anything `secret` is stored encrypted and never
 * shown again: editing later, a blank secret keeps what is saved. Anything else is a setting:
 * stored the same way, but shown back so the person can see and change it.
 */
export interface SetupField {
  readonly key: string
  readonly label: string
  /** `text` by default. `select` needs `options`; a `toggle` is stored as `true` / `false` */
  readonly type?: 'text' | 'select' | 'toggle'
  readonly options?: readonly { readonly value: string; readonly label: string }[]
  /** Used when the person leaves it alone, and pre-filled in the form. Needed to make a select or toggle optional */
  readonly default?: string
  readonly secret?: boolean
  readonly help?: string
  readonly placeholder?: string
  readonly optional?: boolean
  /** Tucked under "More options", for settings most people leave alone */
  readonly advanced?: boolean
  /** Shown in capitals as it is typed, e.g. a PAN */
  readonly uppercase?: boolean
}

/** @deprecated The old name of {@link SetupField}. */
export type CredentialField = SetupField

/**
 * One screen of a source's "Set me up", in the order the person sees them. The app adds the
 * consent and the save after the last one, so a provider only writes what is its own.
 */
export type SetupStep =
  /**
   * Something to read and do outside the app, e.g. creating an API app. Keep it to one job per
   * screen: a one-sentence `lead`, then short numbered `steps`.
   */
  | {
      readonly kind: 'guide'
      readonly title: string
      /** One sentence on what this screen is for, and how long it takes */
      readonly lead?: string
      /** Short imperative lines, shown as a numbered list: "Open the console and sign in" */
      readonly steps?: readonly string[]
      /** Values the person has to type somewhere else, each with a copy button */
      readonly copy?: readonly { readonly label: string; readonly value: string }[]
      /** A heads-up in a quiet box, e.g. a fee. Plain text */
      readonly note?: string
      readonly links?: readonly { readonly label: string; readonly url: string }[]
    }
  /** Things the person fills in, any number, of any {@link SetupField} type */
  | {
      readonly kind: 'fields'
      readonly title: string
      readonly intro?: string
      readonly fields: readonly SetupField[]
    }

/** One PDF found in a mailbox. */
export interface HoldingsMailAttachment {
  receivedAt: Date
  /** The address of the mailbox it was found in, for messages */
  mailbox: string
  load(): Promise<Uint8Array>
}

/**
 * What the app lets a provider read from the mailboxes of the person being synced. A provider
 * that sets `needsMailbox` gets this; the app handles tokens, sharing and reconnects.
 */
export interface HoldingsMail {
  /**
   * PDF attachments, newest first, of mails whose sender address is exactly `sender` and whose
   * subject starts with `subjectPrefix` (case-insensitive). Only this person's mailboxes.
   */
  findPdfs(query: { sender: string; subjectPrefix: string; limit: number; after: Date | null }): Promise<HoldingsMailAttachment[]>
}

/** Everything a provider is given to sync one person. */
export interface HoldingsSyncContext {
  owner: { id: string; name: string }
  /** What the person saved, plus anything the provider stored earlier (a session). Never sent to the browser */
  credentials: Readonly<Record<string, string>>
  /** Whether the person asked to also correct past snapshots: read older data if the source has any */
  backfill: boolean
  /** What the provider's login step returned, when the person just completed it. Else null */
  loginResult: string | null
  /** For any HTTP call: it has a timeout */
  fetch: typeof fetch
  mail: HoldingsMail
}

export interface HoldingsSyncOutput {
  /** Newest first. The first updates Net Worth; the rest only matter when backfilling. Empty when nothing was read */
  statements: HoldingsStatement[]
  /** Said to the person as they are. Never put a secret, URL or header in one */
  problems: string[]
  /** The person has to complete the provider's login first */
  loginRequired?: boolean
  /** The saved credentials do not work (wrong PAN, revoked keys): ask for them again, and do not retry until then */
  credentialsRefused?: boolean
  /**
   * Replaces the stored credentials, e.g. to keep a session token or drop a dead one. Start from
   * `ctx.credentials`, so what the person saved is kept.
   */
  credentials?: Record<string, string>
}

/** A step the person completes on the provider's own site before a sync can read anything. */
export interface HoldingsLogin {
  /** Button text, e.g. `Log in to Zerodha` */
  readonly label: string
  /** Tells the person what to copy back afterwards */
  readonly help: string
  /** Where to send the person, built from their saved credentials */
  url(credentials: Readonly<Record<string, string>>): string
}

export interface HoldingsProvider {
  /** Stable id stored in the household's opt-in list */
  readonly id: string
  readonly displayName: string
  readonly description: string
  readonly assetClass: HoldingAssetClass
  readonly coverage: HoldingCoverage

  // ── What the screens say, so no screen knows a source by name ──
  /** One line under the description on how it gets the data, e.g. which mails it reads */
  readonly howItWorks: string
  /** Saying where it reads from: "No <readsFrom> was read." (`statement`, `account`) */
  readonly readsFrom: string
  /** What each person gives: `PAN`, `API keys` */
  readonly credentialsNoun: string
  /** What the person should have ready before starting, as short lines: "A Zerodha account". Shown on the first screen */
  readonly needs: readonly string[]
  /** The sentence the person agrees to when saving */
  readonly consentText: string
  /** What the "also correct past snapshots" box promises */
  readonly backfillLabel: string

  /** Reads from the mailbox. The app then needs a connected mailbox and passes `ctx.mail` */
  readonly needsMailbox: boolean
  /** The widest gap, in days, between a snapshot and what is read for it when backfilling */
  readonly backfillMaxDays: number

  /**
   * The provider's own "Set me up": the screens a person walks through once to connect it
   * (instructions, then what to fill in). Every field in a `fields` step is stored per person
   * and given back to `sync` in `ctx.credentials`.
   */
  readonly setup: readonly SetupStep[]
  /** Returns a message when the values are not acceptable, else null */
  validateCredentials(values: Readonly<Record<string, string>>): string | null
  /** Cleans values before they are validated and stored, e.g. capitals for a PAN */
  normalizeCredentials?(values: Record<string, string>): Record<string, string>
  /** Set when a sync needs the person to sign in somewhere first */
  readonly login?: HoldingsLogin

  /**
   * Reads what one person holds. Handle your own failures and report them in `problems`: an
   * exception that escapes is shown as a generic "try again later".
   */
  sync(ctx: HoldingsSyncContext): Promise<HoldingsSyncOutput>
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

/** The broker no longer accepts the session (they expire daily): the person has to log in again. */
export class HoldingsLoginRequiredError extends Error {
  constructor(message = 'The broker session has expired. Log in again.') {
    super(message)
    this.name = 'HoldingsLoginRequiredError'
  }
}

/** The broker refused a login, or could not be read. The message is safe to show. */
export class HoldingsLoginError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'HoldingsLoginError'
  }
}
