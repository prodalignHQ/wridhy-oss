import { PDFParse } from 'pdf-parse'
import { throwIfPasswordError, type BankParser, type ParsedTransaction, type ParseOptions } from '../base.parser.js'
import { createParserLogger } from '../logger.js'

const log = createParserLogger('icici_credit_pdf')

/**
 * ICICI Bank Credit Card Statement Parser (PDF)
 *
 * Supports Amazon Pay ICICI, ICICI Rubyx, and other ICICI credit card PDF statements,
 * including password-protected PDFs when `options.password` is provided.
 *
 * Extracted table columns:
 *   Date (DD/MM/YYYY) | SerNo. | Transaction Details | Reward Points | [Intl.# amount] | Amount (in ₹) [CR]
 */
export const iciciCreditPdfParser: BankParser = {
  bankId: 'icici_credit_pdf',
  displayName: 'ICICI Bank Credit Card (PDF)',

  async parse(buffer: ArrayBuffer, options?: ParseOptions): Promise<ParsedTransaction[]> {
    log.debug(`Starting parse on buffer of size ${buffer.byteLength} bytes`)

    // Quick magic-bytes check so non-PDF buffers (e.g. CSV) fail fast without invoking pdf-parse
    const header = new TextDecoder('ascii').decode(new Uint8Array(buffer.slice(0, 5)))
    if (!header.startsWith('%PDF-')) {
      log.debug('Buffer does not start with %PDF- magic header; skipping PDF parser')
      return []
    }

    try {
      const parser = new PDFParse({
        data: new Uint8Array(buffer),
        ...(options?.password ? { password: options.password } : {}),
      })
      const result = await parser.getText()
      const lines = result.text.split(/\r?\n/)
      log.debug(`Extracted PDF text length: ${result.text.length} chars, total lines: ${lines.length}`)

      const transactions: ParsedTransaction[] = []
      let inTransactionSection = false

      interface PendingTxn {
        dateStr: string
        referenceNo: string
        parts: string[]
      }
      let pending: PendingTxn | null = null

      const txnStartRegex = /^(\d{2}\/\d{2}\/\d{4})\s+(\d{6,})\s*(.*)$/
      const cardMaskRegex = /^\d{4}[X*]+\d{4}$/i

      const flushPending = () => {
        if (!pending) return
        const txn = parsePendingTransaction(pending.dateStr, pending.referenceNo, pending.parts)
        if (txn) {
          transactions.push(txn)
        } else {
          log.debug(
            `Skipped unparseable transaction block: ${pending.dateStr} ${pending.referenceNo} ${pending.parts.join(' ')}`
          )
        }
        pending = null
      }

      for (const rawLine of lines) {
        const line = rawLine.trim()
        if (!line) continue

        // Detect start of transaction table on any page
        if (/^Date\s+SerNo\.\s+Transaction Details/i.test(line)) {
          flushPending()
          inTransactionSection = true
          continue
        }

        if (!inTransactionSection) continue

        // Detect end of transaction table on the current page
        if (
          /^Credit Limit\s*\(/i.test(line) ||
          /^#\s*International Spends/i.test(line) ||
          /^--\s*\d+\s+of\s+\d+\s*--$/i.test(line) ||
          /^Page\s+\d+\s+of\s+\d+$/i.test(line) ||
          /^STATEMENT SUMMARY$/i.test(line) ||
          /^GREAT OFFERS ON YOUR CARD$/i.test(line)
        ) {
          flushPending()
          inTransactionSection = false
          continue
        }

        // Skip multi-line header fragments and masked card numbers before the first transaction
        if (
          !pending &&
          (/^(Points|Intl\.?#|amount|Amount\s*\(in.*\))$/i.test(line) || cardMaskRegex.test(line))
        ) {
          continue
        }

        // Check if this line starts a new transaction
        const startMatch = line.match(txnStartRegex)
        if (startMatch) {
          flushPending()
          pending = {
            dateStr: startMatch[1]!,
            referenceNo: startMatch[2]!,
            parts: startMatch[3] ? [startMatch[3].trim()] : [],
          }
          continue
        }

        // Continuation line (e.g. wrapped merchant name or trailing reward points + amount)
        if (pending && !cardMaskRegex.test(line)) {
          pending.parts.push(line)
        }
      }

      flushPending()

      log.debug(`Finished parsing ICICI credit card PDF: extracted ${transactions.length} transactions`)
      return transactions
    } catch (err: any) {
      throwIfPasswordError(err)
      log.error('Exception during ICICI credit card PDF parsing:', err)
      return []
    }
  },
}

/**
 * Parse a buffered transaction block into a ParsedTransaction.
 *
 * Handles both domestic and international formats:
 * - Domestic:      "<description> <rewardPoints> <inrAmount> [CR]"
 * - International: "<description> <rewardPoints> <intlAmount> <CURRENCY> <inrAmount> [CR]"
 */
function parsePendingTransaction(
  dateStr: string,
  referenceNo: string,
  parts: string[]
): ParsedTransaction | null {
  const joined = parts.join(' ').replace(/\s+/g, ' ').trim()
  if (!joined) return null

  const [day, month, year] = dateStr.split('/').map(Number)
  const date = new Date(year!, month! - 1, day!)
  if (isNaN(date.getTime())) return null

  // Match international format first: <desc> <points> <intlAmt> <CCY> <inrAmt> [CR]
  const intlMatch = joined.match(
    /^(.*?)\s+(-?\d+)\s+([\d,]+\.\d+)\s+([A-Z]{3})\s+([\d,]+\.\d{2})(?:\s+(CR))?$/i
  )
  if (intlMatch) {
    const description = intlMatch[1]!.trim()
    const amount = parseFloat(intlMatch[5]!.replace(/,/g, ''))
    const isCredit = intlMatch[6]?.toUpperCase() === 'CR'
    if (!description || isNaN(amount) || amount === 0) return null

    return {
      date,
      description,
      amount: Math.abs(amount),
      type: isCredit ? 'credit' : 'debit',
      referenceNo,
    }
  }

  // Match domestic format: <desc> <points> <inrAmt> [CR]
  const domesticMatch = joined.match(/^(.*?)\s+(-?\d+)\s+([\d,]+\.\d{2})(?:\s+(CR))?$/i)
  if (domesticMatch) {
    const description = domesticMatch[1]!.trim()
    const amount = parseFloat(domesticMatch[3]!.replace(/,/g, ''))
    const isCredit = domesticMatch[4]?.toUpperCase() === 'CR'
    if (!description || isNaN(amount) || amount === 0) return null

    return {
      date,
      description,
      amount: Math.abs(amount),
      type: isCredit ? 'credit' : 'debit',
      referenceNo,
    }
  }

  return null
}
