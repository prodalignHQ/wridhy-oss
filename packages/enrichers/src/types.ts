// ─── Input: a vendor email, already decoded from Gmail (or any other source) ──

export interface EmailAttachment {
  filename: string
  mimeType: string
  /** Loads the attachment bytes. Only called when a provider needs it. */
  getData(): Promise<Uint8Array>
}

export interface RawEmail {
  /** Id of the message in its source mailbox (Gmail message id) */
  id: string
  /** Raw `From` header, e.g. `Swiggy <noreply@swiggy.in>` */
  from: string
  subject: string
  receivedAt: Date
  html: string | null
  text: string | null
  attachments: EmailAttachment[]
}

// ─── Output: a normalized order, whichever vendor it came from ───────────────

export type EnrichmentCategory = 'food'

export interface OrderItem {
  name: string
  quantity: number
  /** Line total as billed, when the source states it */
  amount: number | null
}

export interface OrderCharge {
  label: string
  /** Negative for discounts */
  amount: number
  kind: 'fee' | 'tax' | 'discount' | 'other'
}

export interface OrderPayment {
  method: string
  amount: number
}

export interface ParsedOrder {
  provider: string
  category: EnrichmentCategory
  externalOrderId: string
  /** Restaurant / store the order was placed with */
  vendorName: string
  vendorAddress: string | null
  orderedAt: Date
  items: OrderItem[]
  charges: OrderCharge[]
  /** What the customer paid in all */
  totalPaid: number
  /** Split by payment method, when the email states it */
  payments: OrderPayment[]
  currency: 'INR'
  /** Id of the email this was read from */
  sourceMessageId: string
}

// ─── A vendor integration ────────────────────────────────────────────────────

export interface EnrichmentProvider {
  /** Stable id stored in the database and in the household's opt-in list */
  readonly id: string
  readonly displayName: string
  readonly category: EnrichmentCategory
  /** Sender domains or addresses to search for, e.g. `swiggy.in` */
  readonly senders: readonly string[]
  /** Extra Gmail search terms that keep marketing mail out, e.g. `subject:(order)` */
  readonly searchHint?: string
  /** Tells whether a bank narration / merchant looks like a payment to this vendor */
  matchesTransaction(text: string): boolean
  /**
   * Reads one email. Returns null when it is not an order (marketing, a different
   * template) so the caller can skip it. Must not throw on unfamiliar emails.
   */
  parse(email: RawEmail): Promise<ParsedOrder | null>
}
