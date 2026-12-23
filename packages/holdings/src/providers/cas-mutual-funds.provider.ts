import { parseCasText } from '../cas.js'
import { pdfToText } from '../pdf.js'
import {
  HoldingsParseError,
  HoldingsPasswordError,
  type HoldingsProvider,
  type HoldingsStatement,
} from '../types.js'

const PAN = /^[A-Z]{5}[0-9]{4}[A-Z]$/

const SENDER = 'eCAS@cdslstatement.com'
const SUBJECT_PREFIX = 'CDSL Consolidated Account Statement (CAS) across'
/** Months of older statements read when backfilling */
const BACKFILL_MONTHS = 12

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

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
  howItWorks: `Looks in your connected email for mail from ${SENDER} whose subject starts with “${SUBJECT_PREFIX}”.`,
  readsFrom: 'statement',
  credentialsNoun: 'PAN',
  needs: [`The monthly statement email from ${SENDER}, in a Gmail account you have connected`, 'Your PAN (it opens the statement)'],
  consentText: `I agree that CDSL CAS: Mutual Funds may read the emails from ${SENDER} in the Gmail accounts I connect, and use my PAN only to open the statement. I can withdraw this at any time.`,
  backfillLabel: 'Also correct past net worth snapshots from your earlier statements (how many is in your settings)',
  needsMailbox: true,
  backfillMaxDays: 16,
  setup: [
    {
      kind: 'guide',
      title: 'Make sure the statement reaches you',
      lead: `CDSL emails a statement every month. This reads it from your mailbox, so nothing needs uploading.`,
      steps: [
        `Check that mail from ${SENDER} reaches a Gmail account you have connected in Settings → Connectors → Email.`,
        'No statement yet? Ask CDSL to send one (link below). It arrives within a few minutes.',
      ],
      links: [{ label: 'Ask CDSL for a statement', url: 'https://www.cdslindia.com/Investors/CAS.html' }],
    },
    {
      kind: 'fields',
      title: 'Your PAN',
      fields: [
        {
          key: 'pan',
          label: 'PAN',
          secret: true,
          uppercase: true,
          placeholder: 'ABCDE1234F',
          help: 'The statement PDF is locked with your PAN. It is stored encrypted and only used to open the PDF.',
        },
        {
          key: 'backfillMonths',
          label: 'Months of statements to read when correcting past snapshots',
          type: 'select',
          advanced: true,
          default: String(BACKFILL_MONTHS),
          options: [
            { value: '3', label: '3 months' },
            { value: '6', label: '6 months' },
            { value: '12', label: '12 months' },
          ],
        },
      ],
    },
  ],
  normalizeCredentials(values) {
    // A PAN is printed in capitals: accept it however it was typed
    return values['pan'] ? { ...values, pan: values['pan'].toUpperCase() } : values
  },
  validateCredentials(values) {
    return PAN.test((values['pan'] ?? '').toUpperCase()) ? null : 'Enter a valid PAN, such as ABCDE1234F.'
  },
  async sync(ctx) {
    const months = [3, 6, 12].includes(Number(ctx.credentials['backfillMonths'])) ? Number(ctx.credentials['backfillMonths']) : BACKFILL_MONTHS
    const limit = ctx.backfill ? months + 1 : 1
    const after = ctx.backfill ? new Date(Date.now() - (months + 2) * 31 * 86_400_000) : null
    const found = await ctx.mail.findPdfs({ sender: SENDER, subjectPrefix: SUBJECT_PREFIX, limit, after })
    if (found.length === 0) {
      return { statements: [], problems: [`No email from ${SENDER} with a subject starting “${SUBJECT_PREFIX}” was found.`] }
    }

    const pan = (ctx.credentials['pan'] ?? '').toUpperCase()
    const statements: HoldingsStatement[] = []
    const problems: string[] = []
    let attempts = 0
    let refused = 0
    // Newest first. A statement the PAN does not open is skipped and said so; only when every
    // one was refused is the PAN itself called wrong.
    for (const f of found) {
      if (statements.length >= limit) break
      attempts++
      try {
        const statement = parseCasText(await pdfToText(await f.load(), pan))
        if (statements.some((o) => sameDay(o.asOf, statement.asOf))) continue
        statements.push(statement)
      } catch (err) {
        if (err instanceof HoldingsPasswordError) {
          refused++
          problems.push(`A statement in ${f.mailbox} did not open with the PAN saved for ${ctx.owner.name}.`)
        } else if (err instanceof HoldingsParseError) {
          problems.push(`A statement in ${f.mailbox} could not be read: ${err.message}`)
        } else {
          throw err
        }
      }
    }
    return { statements, problems, credentialsRefused: attempts > 0 && refused === attempts && statements.length === 0 }
  },
}
