import type { ParsedOrder } from '@wridhy/enrichers'
import type { Requester } from '../gmail.service.js'

/** Why a provider could not be read in this run. */
export interface SourceProblem {
  providerId: string
  kind: 'NOT_CONNECTED' | 'CREDENTIALS_REJECTED' | 'FETCH_FAILED' | 'NEEDS_BROWSER'
  message: string
}

/** What one source produced for the providers that share it. */
export interface SourceOutcome {
  orders: ParsedOrder[]
  /** Records the source returned, whether or not they were orders */
  recordsRead: number
  /** Of `recordsRead`, the ones no provider could turn into an order */
  recordsSkipped: number
  /** What was read, for display: mailbox addresses for Gmail */
  scanned: string[]
  /** Connections that must be authorised again, by display name: mailbox addresses for Gmail */
  needsReconnect: string[]
  problems: SourceProblem[]
}

export interface SourceRunParams extends Requester {
  /**
   * The window to ask for, wider than the user's range because a payment posts a few
   * days after the order. `to` is exclusive.
   */
  from: Date
  to: Date
}

export const emptyOutcome = (): SourceOutcome => ({
  orders: [],
  recordsRead: 0,
  recordsSkipped: 0,
  scanned: [],
  needsReconnect: [],
  problems: [],
})
