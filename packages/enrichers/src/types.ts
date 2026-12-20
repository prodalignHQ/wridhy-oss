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

/** A kind of vendor, such as food delivery. It becomes a menu under Settings → Connectors. */
export interface EnrichmentCategoryDef {
  /** Stable id a provider points to with `category`, e.g. `food` */
  id: string
  /** Menu name, e.g. "Food Delivery Orders" */
  label: string
  /** One or two sentences shown at the top of the menu */
  description: string
  /** Name of a lucide icon, in kebab-case, e.g. `utensils-crossed`. Browse https://lucide.dev/icons */
  icon: string
}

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

/** A labelled fact that has no place in the items and charges, e.g. `Vehicle: KA01AB1234`. */
export interface OrderDetail {
  label: string
  value: string
}

export interface ParsedOrder {
  provider: string
  /** Id of one of the registered categories */
  category: string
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
  /**
   * Anything else worth showing that is not an item or a charge: a vehicle number,
   * litres of fuel, a delivery status. Shown as label/value rows. Optional.
   */
  details?: OrderDetail[]
  /** Id of the email this was read from */
  sourceMessageId: string
}

/** How close an order and a bank transaction must be to count as the same purchase. */
export interface MatchOptions {
  /** Amounts this close (in rupees) count as equal, to absorb rounding. Default 1 */
  amountTolerance?: number
  /** How many days before the order a transaction may be dated. Default 1 */
  daysBefore?: number
  /** How many days after the order a transaction may be dated. Default 4 (card postings lag) */
  daysAfter?: number
}

// ─── A vendor integration ────────────────────────────────────────────────────

export interface EnrichmentProvider {
  /** Stable id stored in the database and in the household's opt-in list */
  readonly id: string
  readonly displayName: string
  /** Id of a category in `categories.ts`. An unknown id is refused when the app starts */
  readonly category: string
  /** Sender domains or addresses to search for, e.g. `swiggy.in` */
  readonly senders: readonly string[]
  /** Extra Gmail search terms that keep marketing mail out, e.g. `subject:(order)` */
  readonly searchHint?: string
  /** Override the default matching window, e.g. when a vendor's charges post late */
  readonly matchOptions?: MatchOptions
  /** Tells whether a bank narration / merchant looks like a payment to this vendor */
  matchesTransaction(text: string): boolean
  /**
   * Reads one email. Returns null when it is not an order (marketing, a different
   * template) so the caller can skip it. Must not throw on unfamiliar emails.
   */
  parse(email: RawEmail): Promise<ParsedOrder | null>
}
