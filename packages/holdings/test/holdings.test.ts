import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createHash } from 'node:crypto'
import {
  extractRequestToken,
  findHoldingsConflict,
  kiteSessionExpiry,
  matchHoldings,
  parseCasText,
  parseKiteHoldings,
  guessFundTag,
  casMutualFundsProvider,
  zerodhaStocksProvider,
  type HoldingsSyncContext,
  type ParsedHolding,
} from '../src/index.js'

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

// ─── Zerodha ─────────────────────────────────────────────────────────────────

const KITE_ROWS = [
  { tradingsymbol: 'INFY', isin: 'INE009A01021', quantity: 10, t1_quantity: 2, collateral_quantity: 0, average_price: 1500, last_price: 1600, close_price: 1590 },
  // Pledged for margin: nothing free, still owned
  { tradingsymbol: 'SBIN', isin: 'INE062A01020', quantity: 0, t1_quantity: 0, collateral_quantity: 5, average_price: 800, last_price: 760, close_price: 766 },
  // The same share in a second lot: one holding, weighted average price
  { tradingsymbol: 'SBIN', isin: 'INE062A01020', quantity: 5, average_price: 700, last_price: 760, close_price: 766 },
  // Sold out, and a row with no ISIN: nothing to keep
  { tradingsymbol: 'GONE', isin: 'INE000000001', quantity: 0, average_price: 10, last_price: 11 },
  { tradingsymbol: 'ODD', isin: '', quantity: 3, average_price: 10, last_price: 11 },
]

test('turns Kite holdings into stocks: settled + T+1 + pledged, lots merged, nothing sold kept', () => {
  const asOf = new Date(2026, 11, 23)
  const st = parseKiteHoldings(KITE_ROWS, 'AB1234', asOf)
  assert.equal(st.asOf, asOf)
  assert.deepEqual(
    st.holdings.map((h) => [h.assetClass, h.name, h.isin, h.account, h.units, h.nav, h.invested, h.value]),
    [
      ['stock', 'INFY', 'INE009A01021', 'zerodha:AB1234', 12, 1600, 18000, 19200],
      ['stock', 'SBIN', 'INE062A01020', 'zerodha:AB1234', 10, 760, 7500, 7600],
    ]
  )
})

test('reads the request token from the redirect address or on its own', () => {
  assert.equal(extractRequestToken('http://localhost:3000/?action=login&type=login&status=success&request_token=AbC123xyz987&other=1'), 'AbC123xyz987')
  assert.equal(extractRequestToken('  AbC123xyz987 '), 'AbC123xyz987')
  assert.equal(extractRequestToken('http://localhost:3000/?status=error'), null)
  assert.equal(extractRequestToken(''), null)
})

test('a Kite session ends at the next 6 AM IST', () => {
  // 23 Dec 2026 10:00 IST (04:30 UTC) -> 24 Dec 06:00 IST (00:30 UTC)
  assert.equal(kiteSessionExpiry(new Date('2026-12-23T04:30:00Z')).toISOString(), '2026-12-24T00:30:00.000Z')
  // 23 Dec 02:00 IST (22 Dec 20:30 UTC) -> the same morning, 06:00 IST
  assert.equal(kiteSessionExpiry(new Date('2026-12-22T20:30:00Z')).toISOString(), '2026-12-23T00:30:00.000Z')
})

const jsonResponse = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
const CREDS = { apiKey: 'key123456', apiSecret: 'secret123456' }

const noMail = { findPdfs: async () => [] }
const ctxFor = (over: Partial<HoldingsSyncContext>): HoldingsSyncContext => ({
  owner: { id: 'o1', name: 'Rori' },
  credentials: CREDS,
  backfill: false,
  loginResult: null,
  fetch: (async () => jsonResponse(500, {})) as unknown as typeof fetch,
  mail: noMail,
  ...over,
})
const SESSION = {
  accessToken: 'tok',
  sessionUserId: 'AB1234',
  sessionExpiresAt: new Date(Date.now() + 3_600_000).toISOString(),
}

test('a login exchanges the request token with the SHA-256 checksum Kite asks for, and keeps the session', async () => {
  let seen: { url: string; body: URLSearchParams; headers: Record<string, string> } | null = null
  const calls: string[] = []
  const fake = (async (url: string, init: RequestInit) => {
    calls.push(url)
    if (url.endsWith('/session/token')) {
      seen = { url, body: init.body as URLSearchParams, headers: init.headers as Record<string, string> }
      return jsonResponse(200, { status: 'success', data: { access_token: 'tok', user_id: 'AB1234' } })
    }
    return jsonResponse(200, { status: 'success', data: KITE_ROWS })
  }) as unknown as typeof fetch
  const out = await zerodhaStocksProvider.sync(ctxFor({ loginResult: 'http://x/?request_token=REQTOKEN123', fetch: fake }))
  assert.equal(seen!.url, 'https://api.kite.trade/session/token')
  assert.equal(seen!.headers['X-Kite-Version'], '3')
  assert.equal(seen!.body.get('checksum'), createHash('sha256').update('key123456REQTOKEN123secret123456').digest('hex'))
  assert.equal(out.statements[0]!.holdings.length, 2)
  assert.equal(out.statements[0]!.holdings[0]!.account, 'zerodha:AB1234')
  // What the person saved is kept, and the session is added for the rest of the day
  assert.equal(out.credentials?.['apiKey'], 'key123456')
  assert.equal(out.credentials?.['accessToken'], 'tok')
  assert.equal(out.credentials?.['sessionUserId'], 'AB1234')
  assert.deepEqual(calls.map((u) => u.split('/').pop()), ['token', 'holdings'])
})

test('says what went wrong when Kite refuses the login', async () => {
  const refuse = (message: string) => (async () => jsonResponse(403, { status: 'error', message })) as unknown as typeof fetch
  const run = (loginResult: string, message = '') => zerodhaStocksProvider.sync(ctxFor({ loginResult, fetch: refuse(message) }))
  assert.match((await run('nonsense address')).problems[0]!, /request_token/)
  assert.match((await run('REQTOKEN123', 'Invalid checksum.')).problems[0]!, /API secret/)
  const expired = await run('REQTOKEN123', 'Token is invalid or has expired.')
  assert.match(expired.problems[0]!, /log in again/)
  assert.equal(expired.statements.length, 0)
  assert.equal(expired.credentials, undefined)
})

test('with a live session it reads holdings with the token header, without a login', async () => {
  let auth = ''
  const ok = (async (_u: string, init: RequestInit) => {
    auth = (init.headers as Record<string, string>)['Authorization']!
    return jsonResponse(200, { status: 'success', data: KITE_ROWS })
  }) as unknown as typeof fetch
  const out = await zerodhaStocksProvider.sync(ctxFor({ credentials: { ...CREDS, ...SESSION }, fetch: ok }))
  assert.equal(auth, 'token key123456:tok')
  assert.equal(out.statements[0]!.holdings.length, 2)
  assert.equal(out.loginRequired, undefined)
  assert.equal(out.credentials, undefined)
})

test('asks for a login when there is no session, and forgets one Kite no longer accepts', async () => {
  const none = await zerodhaStocksProvider.sync(ctxFor({}))
  assert.equal(none.loginRequired, true)
  assert.match(none.problems[0]!, /Log in to Zerodha for Rori/)

  const expired = (async () => jsonResponse(403, { status: 'error', error_type: 'TokenException', message: 'Incorrect `api_key` or `access_token`.' })) as unknown as typeof fetch
  const out = await zerodhaStocksProvider.sync(ctxFor({ credentials: { ...CREDS, ...SESSION }, fetch: expired }))
  assert.equal(out.loginRequired, true)
  assert.deepEqual(out.credentials, CREDS)

  // A token past its end is not even tried
  const stale = await zerodhaStocksProvider.sync(ctxFor({ credentials: { ...CREDS, ...SESSION, sessionExpiresAt: new Date(Date.now() - 1000).toISOString() } }))
  assert.equal(stale.loginRequired, true)
})

test('the CAS provider owns its PAN: capitals, and a clear message when no statement is in the mailbox', async () => {
  const cas = casMutualFundsProvider
  assert.deepEqual(cas.normalizeCredentials?.({ pan: 'abcde1234f' }), { pan: 'ABCDE1234F' })
  assert.equal(cas.validateCredentials({ pan: 'abcde1234f' }), null)
  assert.ok(cas.validateCredentials({ pan: 'nope' }))
  let query: any
  const out = await cas.sync(ctxFor({ credentials: { pan: 'ABCDE1234F' }, backfill: true, mail: { findPdfs: async (q) => ((query = q), []) } }))
  assert.equal(out.statements.length, 0)
  assert.match(out.problems[0]!, /eCAS@cdslstatement\.com/)
  assert.equal(query.sender, 'eCAS@cdslstatement.com')
  assert.equal(query.limit, 13)
  assert.ok(query.after instanceof Date)
  const latest = await cas.sync(ctxFor({ credentials: { pan: 'ABCDE1234F' }, mail: { findPdfs: async (q) => ((query = q), []) } }))
  assert.equal(query.limit, 1)
  assert.equal(query.after, null)
  assert.equal(latest.credentialsRefused, undefined)
})

test('Zerodha can be on beside other brokers but not beside a source that reports everything', () => {
  assert.equal(findHoldingsConflict(['zerodha-stocks', 'cas-mutual-funds']), null)
})

const stock = (over: Partial<ParsedHolding>): ParsedHolding => ({
  assetClass: 'stock', name: 'INFY', isin: 'INE009A01021', folio: null, schemeCode: 'INFY', account: 'zerodha:AB1234',
  units: 12, nav: 1600, invested: 18000, value: 19200, ...over,
})

test('matches a stock to the row typed in by hand, by ISIN or by symbol', () => {
  const rows = [
    { id: 'a', name: 'Infosys', metadata: { isin: 'INE009A01021' } },
    { id: 'b', name: 'sbin', metadata: {} },
    { id: 'c', name: 'Reliance', metadata: {} },
  ]
  const [infy, sbin, tcs] = matchHoldings(
    [stock({}), stock({ name: 'SBIN', schemeCode: 'SBIN', isin: 'INE062A01020' }), stock({ name: 'TCS', schemeCode: 'TCS', isin: 'INE467B01029' })],
    rows
  )
  assert.deepEqual([infy!.existing?.id, infy!.by], ['a', 'isin'])
  assert.deepEqual([sbin!.existing?.id, sbin!.by], ['b', 'symbol'])
  assert.equal(tcs!.existing, null)
})

test('the same share at another broker account stays its own row', () => {
  const rows = [{ id: 'other', name: 'INFY', metadata: { isin: 'INE009A01021', account: 'groww:XY99', schemeCode: 'INFY' } }]
  assert.equal(matchHoldings([stock({})], rows)[0]!.existing, null)
  const mine = [{ id: 'mine', name: 'INFY', metadata: { isin: 'INE009A01021', account: 'zerodha:AB1234' } }]
  assert.equal(matchHoldings([stock({})], mine)[0]!.existing?.id, 'mine')
})
