/**
 * A made-up depository that emails a monthly PDF of every share under the investor's PAN,
 * locked with a password. It is the worked example for mailbox sources in
 * docs/customization/holdings.md. It is NOT registered, so it never appears in the app.
 *
 * The text of the PDF (see `pnpm --filter @wridhy/holdings text <pdf> <password>`) looks like:
 *
 *   EXAMPLE DEPOSITORY - STATEMENT OF HOLDINGS
 *   Holdings as on 30-11-2026
 *   ISIN          Security            Qty    Rate      Value
 *   INE009A01021  INFOSYS LIMITED     12     1,600.00  19,200.00
 *   Total value 19,200.00
 */
import { pdfToText } from '../src/pdf.js'
import {
  HoldingsParseError,
  HoldingsPasswordError,
  type HoldingsProvider,
  type HoldingsStatement,
  type ParsedHolding,
} from '../src/types.js'

const SENDER = 'statements@exampledepository.test'
const SUBJECT_PREFIX = 'Your monthly holdings statement'
const PAN = /^[A-Z]{5}[0-9]{4}[A-Z]$/

const num = (s: string) => Number(s.replace(/,/g, ''))

/**
 * The statement's text as holdings. Pure: test it on made-up text. Find things by what they say
 * (the ISIN, "as on"), not by position, and refuse text that does not add up to its own total:
 * a half-read statement written to Net Worth is worse than none.
 */
export function parseExampleStatementText(text: string): HoldingsStatement {
  const date = /Holdings as on\s+(\d{2})-(\d{2})-(\d{4})/i.exec(text)
  if (!date) throw new HoldingsParseError('This does not look like an Example Depository statement.')
  const asOf = new Date(Number(date[3]), Number(date[2]) - 1, Number(date[1]))

  const holdings: ParsedHolding[] = []
  const row = /^(INE[0-9A-Z]{8}\d)\s+(.+?)\s+([\d,]+)\s+([\d,]+\.\d{2})\s+([\d,]+\.\d{2})$/
  for (const line of text.split('\n')) {
    const m = row.exec(line.trim())
    if (!m) continue
    holdings.push({
      assetClass: 'stock',
      name: m[2]!,
      isin: m[1]!,
      folio: null,
      schemeCode: null,
      account: null, // PAN-wide: not one broker's account
      units: num(m[3]!),
      nav: num(m[4]!),
      invested: null, // the statement does not say what was paid
      value: num(m[5]!),
    })
  }

  const total = /Total value\s+([\d,]+\.\d{2})/i.exec(text)
  const sum = holdings.reduce((s, h) => s + h.value, 0)
  if (!total || Math.abs(sum - num(total[1]!)) > 0.5) {
    throw new HoldingsParseError('The holdings do not add up to the statement’s total, so nothing was read.')
  }
  return { asOf, holderName: null, holdings }
}

export const exampleStatementProvider: HoldingsProvider = {
  id: 'example-depository-stocks',
  displayName: 'Example Depository: Stocks',
  description: 'Reads the monthly statement Example Depository emails you and updates your stocks in Net Worth.',
  assetClass: 'stock',
  coverage: 'all', // every share under the PAN, at every broker: cannot sit beside a broker source
  howItWorks: `Looks in your connected email for mail from ${SENDER} whose subject starts with “${SUBJECT_PREFIX}”.`,
  readsFrom: 'statement',
  credentialsNoun: 'PAN',
  needs: ['The statement email in a connected Gmail account', 'Your PAN'],
  consentText: `I agree that Example Depository: Stocks may read the emails from ${SENDER} in the Gmail accounts I connect, and use my PAN only to open the statement.`,
  backfillLabel: 'Also correct past net worth snapshots from the last 6 months of statements',
  needsMailbox: true,
  backfillMaxDays: 16,
  setup: [
    {
      kind: 'fields',
      title: 'Your PAN',
      intro: 'It opens the statement PDF, and is kept encrypted.',
      fields: [{ key: 'pan', label: 'PAN', secret: true, uppercase: true, help: 'Opens the statement PDF.' }],
    },
  ],
  normalizeCredentials: (values) => (values['pan'] ? { ...values, pan: values['pan'].toUpperCase() } : values),
  validateCredentials: (values) => (PAN.test((values['pan'] ?? '').toUpperCase()) ? null : 'Enter a valid PAN, such as ABCDE1234F.'),

  async sync(ctx) {
    const limit = ctx.backfill ? 6 : 1
    const after = ctx.backfill ? new Date(Date.now() - 7 * 31 * 86_400_000) : null
    const found = await ctx.mail.findPdfs({ sender: SENDER, subjectPrefix: SUBJECT_PREFIX, limit, after })
    if (found.length === 0) return { statements: [], problems: [`No email from ${SENDER} was found.`] }

    const statements: HoldingsStatement[] = []
    const problems: string[] = []
    let refused = 0
    for (const f of found) {
      try {
        statements.push(parseExampleStatementText(await pdfToText(await f.load(), (ctx.credentials['pan'] ?? '').toUpperCase())))
      } catch (err) {
        if (err instanceof HoldingsPasswordError) {
          refused++
          problems.push(`A statement in ${f.mailbox} did not open with the PAN saved for ${ctx.owner.name}.`)
        } else if (err instanceof HoldingsParseError) {
          problems.push(`A statement in ${f.mailbox} could not be read: ${err.message}`)
        } else throw err
      }
    }
    // Only when every statement was refused is the PAN itself wrong
    return { statements, problems, credentialsRefused: refused === found.length }
  },
}
