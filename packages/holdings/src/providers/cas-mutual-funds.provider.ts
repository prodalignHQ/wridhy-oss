import { parseCasText } from '../cas.js'
import { pdfToText } from '../pdf.js'
import type { HoldingsProvider } from '../types.js'

const PAN = /^[A-Z]{5}[0-9]{4}[A-Z]$/

/**
 * Mutual fund holdings from the monthly CDSL Consolidated Account Statement, which CDSL emails
 * as a PDF locked with the investor's PAN. One statement lists every folio under that PAN, at
 * every fund house, so this source has `coverage: 'all'`.
 */
export const casMutualFundsProvider: HoldingsProvider = {
  id: 'cas-mutual-funds',
  displayName: 'CDSL CAS: Mutual Funds',
  description:
    'Reads the monthly Consolidated Account Statement CDSL emails you and updates your mutual funds with the latest units, value and amount invested.',
  assetClass: 'mutual_fund',
  coverage: 'all',
  source: {
    type: 'gmail',
    sender: 'eCAS@cdslstatement.com',
    subjectPrefix: 'CDSL Consolidated Account Statement (CAS) across',
  },
  credentials: [
    {
      key: 'pan',
      label: 'PAN',
      secret: true,
      help: 'The statement PDF is locked with your PAN. It is stored encrypted and only used to open the PDF.',
    },
  ],
  validateCredentials(values) {
    return PAN.test((values['pan'] ?? '').toUpperCase()) ? null : 'Enter a valid PAN, such as ABCDE1234F.'
  },
  async parse(file, credentials) {
    const text = await pdfToText(file, (credentials['pan'] ?? '').toUpperCase())
    return parseCasText(text)
  },
}
