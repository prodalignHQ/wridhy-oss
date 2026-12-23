import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getHoldingsProvider, matchHoldings, type HoldingsSyncContext } from '../src/index.js'
import { exampleBrokerProvider, parseExampleBrokerHoldings } from '../examples/example-broker.provider.js'
import { exampleStatementProvider, parseExampleStatementText } from '../examples/example-statement.provider.js'

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
const ctx = (over: Partial<HoldingsSyncContext>): HoldingsSyncContext => ({
  owner: { id: 'o1', name: 'Rori' },
  credentials: { apiKey: 'abcdefghijklmnop1234', pan: 'ABCDE1234F' },
  backfill: false,
  loginResult: null,
  fetch: (async () => json(500, {})) as unknown as typeof fetch,
  mail: { findPdfs: async () => [] },
  ...over,
})

test('the examples are not registered, so they never appear in the app', () => {
  assert.equal(getHoldingsProvider('example-broker'), undefined)
  assert.equal(getHoldingsProvider('example-depository-stocks'), undefined)
})

test('example broker: reads the API, drops what it cannot keep, asks again for a refused key', async () => {
  const body = {
    accountId: 'EB-1001',
    holdings: [
      { symbol: 'INFY', isin: 'INE009A01021', qty: 12, avgPrice: 1500, ltp: 1600 },
      { symbol: 'SOLD', isin: 'INE000000001', qty: 0, avgPrice: 10, ltp: 11 },
    ],
  }
  let auth = ''
  const ok = (async (_u: string, init: RequestInit) => {
    auth = (init.headers as Record<string, string>)['Authorization']!
    return json(200, body)
  }) as unknown as typeof fetch
  const out = await exampleBrokerProvider.sync(ctx({ fetch: ok }))
  assert.equal(auth, 'Bearer abcdefghijklmnop1234')
  assert.deepEqual(
    out.statements[0]!.holdings.map((h) => [h.name, h.account, h.units, h.invested, h.value]),
    [['INFY', 'examplebroker:EB-1001', 12, 18000, 19200]]
  )
  const revoked = await exampleBrokerProvider.sync(ctx({ fetch: (async () => json(401, {})) as unknown as typeof fetch }))
  assert.equal(revoked.credentialsRefused, true)
  const down = await exampleBrokerProvider.sync(ctx({}))
  assert.equal(down.credentialsRefused, undefined)
  assert.equal(down.statements.length, 0)
  // And the holdings find the row you typed in by hand
  const [m] = matchHoldings(parseExampleBrokerHoldings(body, new Date()).holdings, [{ id: 'a', name: 'infy', metadata: {} }])
  assert.deepEqual([m!.existing?.id, m!.by], ['a', 'symbol'])
})

const TEXT = `EXAMPLE DEPOSITORY - STATEMENT OF HOLDINGS
Holdings as on 30-11-2026
ISIN          Security            Qty    Rate      Value
INE009A01021  INFOSYS LIMITED     12     1,600.00  19,200.00
INE062A01020  STATE BANK OF INDIA 10     760.00    7,600.00
Total value 26,800.00
`

test('example statement: reads rows by what they say, and refuses text that does not add up', () => {
  const st = parseExampleStatementText(TEXT)
  assert.equal(st.asOf.getMonth(), 10)
  assert.deepEqual(
    st.holdings.map((h) => [h.isin, h.name, h.units, h.value]),
    [
      ['INE009A01021', 'INFOSYS LIMITED', 12, 19200],
      ['INE062A01020', 'STATE BANK OF INDIA', 10, 7600],
    ]
  )
  assert.throws(() => parseExampleStatementText(TEXT.replace('26,800.00', '99,999.00')), /add up/)
  assert.throws(() => parseExampleStatementText('Dear customer, your OTP is 1234'), /does not look like/)
})

test('example statement: says so when nothing is in the mailbox, and reads what the person is told', async () => {
  const none = await exampleStatementProvider.sync(ctx({}))
  assert.match(none.problems[0]!, /statements@exampledepository\.test/)
  // An attachment that is not a PDF is reported, not thrown, and is not the PAN's fault
  const junk = await exampleStatementProvider.sync(
    ctx({ mail: { findPdfs: async () => [{ receivedAt: new Date(), mailbox: 'me@example.test', load: async () => new Uint8Array([1, 2, 3]) }] } })
  )
  assert.equal(junk.statements.length, 0)
  assert.match(junk.problems[0]!, /could not be read/)
  assert.equal(junk.credentialsRefused, false)
})
