// ─── Parsed Transaction Shape ─────────────────────────────────────────────────

export interface ParsedTransaction {
  /** Transaction date */
  date: Date
  /** Raw description / narration from the statement */
  description: string
  /** Always a positive number */
  amount: number
  /** debit = money going out, credit = money coming in */
  type: 'debit' | 'credit'
  /** Closing/running balance (if the statement provides it) */
  balance?: number
  /** Bank-assigned reference number (cheque number, Sr.No, etc.) */
  referenceNo?: string
}

// ─── Parser Options ──────────────────────────────────────────────────────────

export interface ParseOptions {
  /** Optional password for encrypted/password-protected statements (e.g. PDFs) */
  password?: string
}

export class StatementPasswordError extends Error {
  readonly reason: 'required' | 'incorrect'

  constructor(reason: 'required' | 'incorrect') {
    super(
      reason === 'required'
        ? 'This PDF statement is password-protected. Please provide the password.'
        : 'Incorrect password for this PDF statement.'
    )
    this.name = 'StatementPasswordError'
    this.reason = reason
  }
}

/** Rethrows a typed StatementPasswordError when pdf-parse reports a missing or wrong password. */
export function throwIfPasswordError(err: unknown): void {
  if (err instanceof StatementPasswordError) throw err
  const e = err as { name?: string; message?: string } | null
  if (e?.name === 'PasswordException' || /password/i.test(String(e?.message ?? ''))) {
    const reason = /incorrect/i.test(String(e?.message ?? '')) ? 'incorrect' : 'required'
    throw new StatementPasswordError(reason)
  }
}

// ─── Parser Interface ─────────────────────────────────────────────────────────

export interface BankParser {
  /**
   * Unique identifier for this bank/statement type.
   * Maps to `bankId` used in the upload route.
   * Examples: "icici_savings", "icici_credit"
   */
  readonly bankId: string

  /** Human-readable name shown in the bank selector. */
  readonly displayName: string

  /**
   * Parse a raw file buffer into an array of transactions.
   * @param buffer - ArrayBuffer of the uploaded file
   * @param options - Optional parse options (e.g. PDF password)
   * @returns Array of parsed transactions (may be empty; never throws on
   *          partial parse — bad rows are skipped)
   */
  parse(buffer: ArrayBuffer, options?: ParseOptions): ParsedTransaction[] | Promise<ParsedTransaction[]>
}
