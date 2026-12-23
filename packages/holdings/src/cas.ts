import { HoldingsParseError, type HoldingsStatement, type ParsedHolding } from './types.js'

// Reads the text of a CDSL Consolidated Account Statement (CAS). Only the mutual fund
// holdings table is read for now ("MUTUAL FUND UNITS HELD AS ON dd-mm-yyyy"). The demat
// (stock) section is a separate table in the same file; reading it would be a second
// function here that returns `assetClass: 'stock'` rows.

const NUM = String.raw`\d[\d,]*\.\d+`
const SIGNED = String.raw`-?\d[\d,]*\.\d+`

// One row of the holdings table, once the page furniture is gone and the text is on one line:
//   <code> - <scheme name…> <ISIN> <folio> <units> <nav> <invested> <value> <profit/loss> <profit/loss %>
// pdf-parse can split the ISIN across a line break ("INF769K01D M9"), so it is matched as 12
// characters, with an optional space inside.
const ROW = new RegExp(
  String.raw`(IN[EF][0-9A-Z]{9}|IN[EF][0-9A-Z]{1,8} [0-9A-Z]{1,8})` + // ISIN
    String.raw` (\S+)` + // folio
    ` (${NUM})` + // closing units
    ` (${NUM})` + // NAV
    ` (${NUM}|-|N\\.?A\\.?)` + // cumulative invested
    ` (${NUM})` + // valuation
    ` (${SIGNED})` + // unrealised P/L
    ` (${SIGNED})`, // unrealised P/L %
  'g'
)

const toNumber = (s: string) => Number(s.replace(/,/g, ''))

function parseDate(dmy: string): Date {
  const [d, m, y] = dmy.split('-').map(Number)
  return new Date(y!, m! - 1, d!)
}

/** Drops everything that repeats on each page and is not part of the table. */
function stripPageFurniture(lines: string[], holderName: string | null): string[] {
  const out: string[] = []
  let inHeader = false
  for (const line of lines) {
    // A page break starts at "-- 9 of 13 --" and the running header ends at "About CDSL"
    if (/^-- \d+ of \d+ --$/.test(line.trim())) {
      inHeader = true
      continue
    }
    if (inHeader) {
      if (/About CDSL/i.test(line)) inHeader = false
      continue
    }
    if (/^Page \d+ of \d+$/i.test(line.trim())) continue
    // Hindi translations of the headings come out as replacement characters or Devanagari
    if (/[\uFFFD\u0900-\u097F]/.test(line)) continue
    if (holderName && line.trim() === holderName) continue
    out.push(line.trim())
  }
  return out
}

/** `Zerodha CASE Nifty 50 Index Fund - Direct Plan - Growth Option` from the wrapped cell. */
function splitSchemeCell(cell: string): { schemeCode: string | null; name: string } {
  const text = cell.replace(/\s+/g, ' ').trim()
  const m = /^([0-9A-Za-z]{2,10}) - (.+)$/.exec(text)
  return m ? { schemeCode: m[1]!, name: m[2]!.trim() } : { schemeCode: null, name: text }
}

export function parseCasText(text: string): HoldingsStatement {
  if (!/CONSOLIDATED ACCOUNT STATEMENT/i.test(text)) {
    throw new HoldingsParseError('This PDF is not a Consolidated Account Statement.')
  }

  const holderMatch = /In the single name of\s*\n\s*(.+?)\s*\(\s*PAN\s*:/i.exec(text) ?? /Name\/Joint Name[^\n]*\n\s*(.+)/i.exec(text)
  const holderName = holderMatch?.[1]?.trim() || null

  const period = /PERIOD FROM\s+(\d{2}-\d{2}-\d{4})\s+TO\s+(\d{2}-\d{2}-\d{4})/i.exec(text)
  const sectionStart = /MUTUAL FUND UNITS HELD AS ON\s+(\d{2}-\d{2}-\d{4})/i.exec(text)

  if (!sectionStart) {
    // A demat-only statement has no mutual fund section: nothing is held, not an error
    if (!period) throw new HoldingsParseError('Could not find the statement period.')
    return { asOf: parseDate(period[2]!), holderName, holdings: [] }
  }

  const asOf = parseDate(sectionStart[1]!)
  const afterStart = text.slice(sectionStart.index + sectionStart[0].length)
  const endAt = afterStart.search(/Grand Total/i)
  if (endAt < 0) throw new HoldingsParseError('Could not find the end of the mutual fund table.')
  const grand = /Grand Total\s+(\S+)\s+(\S+)/i.exec(afterStart.slice(endAt))

  const body = stripPageFurniture(afterStart.slice(0, endAt).split('\n'), holderName)
    .join(' ')
    .replace(/\s+/g, ' ')
    // The column headings, which repeat when the table runs onto another page
    .replace(/Scheme Name ISIN Folio No\..*?Loss\(%\)/g, ' ')
    .trim()

  const holdings: ParsedHolding[] = []
  let cursor = 0
  for (const m of body.matchAll(ROW)) {
    const { schemeCode, name } = splitSchemeCell(body.slice(cursor, m.index))
    cursor = m.index + m[0].length
    holdings.push({
      assetClass: 'mutual_fund',
      name,
      isin: m[1]!.replace(/ /g, ''),
      folio: m[2]!,
      schemeCode,
      account: null,
      units: toNumber(m[3]!),
      nav: toNumber(m[4]!),
      invested: /^\d/.test(m[5]!) ? toNumber(m[5]!) : null,
      value: toNumber(m[6]!),
    })
  }

  // The statement states its own total: if the rows do not add up to it, a row was missed
  // or misread, and writing a wrong net worth is worse than writing nothing
  if (grand) {
    const stated = toNumber(grand[2]!)
    const sum = holdings.reduce((s, h) => s + h.value, 0)
    if (!Number.isNaN(stated) && Math.abs(sum - stated) > 1) {
      throw new HoldingsParseError(
        `The funds read from the statement add up to ${sum.toFixed(2)}, but it states ${stated.toFixed(2)}.`
      )
    }
  }

  return { asOf, holderName, holdings }
}
