import { StatementPasswordError, type BankParser, type ParsedTransaction, type ParseOptions } from '../base.parser.js'
import { createParserLogger } from '../logger.js'
import { iciciCreditPdfParser } from './icici-credit-pdf.parser.js'
import { iciciCreditCsvParser } from './icici-credit-csv.parser.js'

const log = createParserLogger('icici_credit')

/**
 * Composite ICICI Bank Credit Card Statement Parser
 *
 * Delegates to PDF and CSV implementations in sequence and returns the
 * successfully extracted transactions.
 */
export const iciciCreditParser: BankParser = {
  bankId: 'icici_credit',
  displayName: 'ICICI Bank Credit Card',

  async parse(buffer: ArrayBuffer, options?: ParseOptions): Promise<ParsedTransaction[]> {
    log.debug(`Starting parse on buffer of size ${buffer.byteLength} bytes`)
    const strategies = [iciciCreditPdfParser, iciciCreditCsvParser]

    for (const strategy of strategies) {
      log.debug(`Attempting strategy: ${strategy.bankId}`)

      try {
        const bufferCopy = buffer.slice(0)
        const results = await strategy.parse(bufferCopy, options)
        if (results.length > 0) {
          log.debug(`Strategy ${strategy.bankId} succeeded with ${results.length} transactions`)
          return results
        }
        log.debug(`Strategy ${strategy.bankId} yielded 0 transactions. Falling back to next.`)
      } catch (error) {
        if (error instanceof StatementPasswordError) throw error
        log.warn(`Strategy ${strategy.bankId} failed with error:`, error)
      }
    }

    log.warn(
      `All strategies [${strategies.map((s) => s.bankId).join(', ')}] failed to parse buffer. Returning 0 transactions.`
    )
    return []
  },
}
