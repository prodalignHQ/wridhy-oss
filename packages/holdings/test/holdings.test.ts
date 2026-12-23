import assert from 'node:assert/strict'
import { test } from 'node:test'
import { findHoldingsConflict, matchHoldings, parseCasText, guessFundTag, type ParsedHolding } from '../src/index.js'

// A made-up statement in the layout CDSL uses: the scheme cell wraps over lines, one ISIN is
// split by a line break, and a page break with its running header falls inside the table.
const CAS = `CONSOLIDATED ACCOUNT STATEMENT (CAS) FOR SECURITIES HELD IN DEMAT
FORM AND INVESTMENTS IN MUTUAL FUNDS FOR THE PERIOD FROM 01-11-2026
TO 30-11-2026
In the single name of
JANE Q SAMPLE ( PAN :ABCDE1234F )
MUTUAL FUND UNITS HELD AS ON 30-11-2026\t30-11-2026 \uFFFD\uFFFD
Scheme Name ISIN Folio No. Closing
Bal
(Units) NAV (\`)
Cumulative
Amount
Invested (in
INR)
Valuation (\`) Unrealised
Profit/Loss
Unreali
sed
Profit/
Loss(%)
111 - Alpha Liquid Fund
- Direct Plan - Growth INF111A01AA1 1234/56 10.000 1000.0000 9,000.00 10,000.00 1,000.00 11.11
222 - Beta Flexi Cap Fund -
Direct Plan Growth INF222B01B
B2 98765 1,000.500 100.0000 80,000.00 1,00,050.00 20,050.00 25.06
-- 9 of 13 --
Central Depository Services (India) Limited
CONSOLIDATED ACCOUNT STATEMENT (CAS) FOR SECURITIES HELD IN DEMAT
\uFFFD\uFFFD\uFFFD\uFFFD
Summary of
Investments About CDSL
JANE Q SAMPLE
333 - Gamma Index Fund -
Direct Plan INF333C01CC3 98765 50.000 20.0000 1,500.00 1,000.00 -500.00 -33.33
Grand Total 90,500.00 1,11,050.00
Page 9 of 12
`

test('reads every row of the holdings table, across a page break and a split ISIN', () => {
  const s = parseCasText(CAS)
  assert.equal(s.holderName, 'JANE Q SAMPLE')
  assert.equal(s.asOf.getFullYear(), 2026)
  assert.equal(s.asOf.getMonth(), 10)
  assert.equal(s.asOf.getDate(), 30)
  assert.deepEqual(
    s.holdings.map((h) => [h.schemeCode, h.name, h.isin, h.folio, h.units, h.invested, h.value]),
    [
      ['111', 'Alpha Liquid Fund - Direct Plan - Growth', 'INF111A01AA1', '1234/56', 10, 9000, 10000],
      ['222', 'Beta Flexi Cap Fund - Direct Plan Growth', 'INF222B01BB2', '98765', 1000.5, 80000, 100050],
      ['333', 'Gamma Index Fund - Direct Plan', 'INF333C01CC3', '98765', 50, 1500, 1000],
    ]
  )
})

test('refuses a statement whose rows do not add up to its own total', () => {
  assert.throws(() => parseCasText(CAS.replace('1,11,050.00', '9,99,999.00')), /add up/)
})

test('a statement with no mutual fund section holds nothing', () => {
  const s = parseCasText('CONSOLIDATED ACCOUNT STATEMENT (CAS)\nFOR THE PERIOD FROM 01-11-2026\nTO 30-11-2026')
  assert.equal(s.holdings.length, 0)
})

test('rejects a PDF that is not a CAS', () => {
  assert.throws(() => parseCasText('hello'), /not a Consolidated Account Statement/)
})

const h = (over: Partial<ParsedHolding>): ParsedHolding => ({
  assetClass: 'mutual_fund', name: 'X', isin: 'INF000000000', folio: null, schemeCode: null, account: null,
  units: 1, nav: 1, invested: 1, value: 1, ...over,
})
const row = (id: string, name: string, metadata: Record<string, unknown> = {}) => ({ id, name, metadata })

test('matches by ISIN and folio, so two folios of one scheme stay apart', () => {
  const rows = [
    row('a', 'SBI Large Cap', { isin: 'INF200K01QX4', folioNumber: '22922152' }),
    row('b', 'SBI Large Cap', { isin: 'INF200K01QX4', folioNumber: '26283812' }),
  ]
  const m = matchHoldings(
    [
      h({ name: 'SBI Large Cap Fund - Direct Plan - Growth', isin: 'INF200K01QX4', folio: '26283812' }),
      h({ name: 'SBI Large Cap Fund - Direct Plan - Growth', isin: 'INF200K01QX4', folio: '22922152' }),
    ],
    rows
  )
  assert.deepEqual(m.map((x) => x.existing?.id), ['b', 'a'])
})

test('finds a fund typed in by hand from its name, and ignores the check digit of a folio', () => {
  const rows = [
    row('p', 'Parag Parikh Flexi Cap'),
    row('t', 'Tata Money Market', { folioNumber: '5629380' }),
  ]
  const m = matchHoldings(
    [
      h({ name: 'Parag Parikh Flexi Cap Fund - Direct Plan Growth', isin: 'INF879O01027', folio: '10227340' }),
      h({ name: 'Tata Money Market Fund Direct Plan - Growth', isin: 'INF277K01PR6', folio: '5629380/45' }),
    ],
    rows
  )
  assert.deepEqual(m.map((x) => [x.existing?.id, x.by]), [['p', 'name'], ['t', 'folio+name']])
})

test('does not take a different fund for the same, and adds when unsure', () => {
  const rows = [row('n', 'SBI Nifty 50 Index'), row('m', 'Something Else', { isin: 'INF999Z01ZZ9' })]
  const m = matchHoldings([h({ name: 'SBI Nifty Next 50 Index Fund - Direct Plan - Growth', isin: 'INF200KA1W00' })], rows)
  assert.equal(m[0]!.existing, null)
})

test('one row is never matched to two holdings', () => {
  const rows = [row('p', 'Parag Parikh Flexi Cap')]
  const m = matchHoldings(
    [
      h({ name: 'Parag Parikh Flexi Cap Fund - Direct Plan Growth', isin: 'INF879O01027', folio: '1' }),
      h({ name: 'Parag Parikh Flexi Cap Fund - Direct Plan Growth', isin: 'INF879O01027', folio: '2' }),
    ],
    rows
  )
  assert.equal(m.filter((x) => x.existing).length, 1)
})

test('a CAS does not combine with another source of the same asset class', () => {
  assert.equal(findHoldingsConflict(['cas-mutual-funds']), null)
  assert.equal(findHoldingsConflict([]), null)
})

test('guesses the equity/debt tag from the scheme name', () => {
  assert.equal(guessFundTag('DSP Liquid Fund - Direct Plan - Growth'), 'debt')
  assert.equal(guessFundTag('Zerodha CASE Life Cycle Fund 2036 - Growth Option'), 'mixed')
  assert.equal(guessFundTag('Parag Parikh Flexi Cap Fund'), 'equity')
})
