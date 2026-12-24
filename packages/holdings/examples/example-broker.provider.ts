/**
 * A made-up broker with an HTTP API and a plain API key. It is the worked example for API sources in
 * docs/customization/holdings.md. It is NOT registered, so it never appears in the app.
 *
 * It pretends the broker has:
 *
 *   GET https://api.examplebroker.test/v1/holdings
 *   Authorization: Bearer <api key>
 *   -> { "accountId": "EB-1001",
 *        "holdings": [ { "symbol": "INFY", "isin": "INE009A01021", "qty": 12, "avgPrice": 1500, "ltp": 1600 } ] }
 *
 * A key that does not expire needs no `login`. For a broker that makes the person sign in each
 * day (Zerodha), see src/providers/zerodha-stocks.provider.ts.
 */
import type { HoldingsProvider, HoldingsStatement, ParsedHolding } from '../src/types.js'

const API = 'https://api.examplebroker.test/v1'
const round2 = (n: number) => Math.round(n * 100) / 100

interface ExampleHolding {
  symbol?: string
  isin?: string
  qty?: number
  avgPrice?: number
  ltp?: number
}

/**
 * The broker's JSON as holdings. Pure, so it is tested without a network. Drop what cannot be
 * kept (nothing held, no ISIN) instead of throwing.
 */
export function parseExampleBrokerHoldings(body: { accountId?: string; holdings?: ExampleHolding[] }, asOf: Date): HoldingsStatement {
  const holdings: ParsedHolding[] = []
  for (const h of body.holdings ?? []) {
    const isin = (h.isin ?? '').trim().toUpperCase()
    const symbol = (h.symbol ?? '').trim()
    const units = h.qty ?? 0
    if (!isin || !symbol || !(units > 0)) continue
    holdings.push({
      assetClass: 'stock',
      name: symbol,
      isin,
      folio: null,
      schemeCode: symbol, // the trading symbol also finds a row you typed in as "INFY"
      account: `examplebroker:${body.accountId ?? 'unknown'}`, // one broker account = its own rows
      units,
      nav: round2(h.ltp ?? 0),
      invested: round2(units * (h.avgPrice ?? 0)),
      value: round2(units * (h.ltp ?? 0)),
    })
  }
  return { asOf, holderName: null, holdings }
}

export const exampleBrokerProvider: HoldingsProvider = {
  id: 'example-broker',
  displayName: 'Example Broker: Stocks',
  description: 'Reads your holdings from Example Broker and updates your stocks in Net Worth.',
  assetClass: 'stock',
  coverage: 'account', // one broker's own account: can sit beside other brokers
  howItWorks: 'Reads your holdings from Example Broker directly with your API key.',
  readsFrom: 'account',
  credentialsNoun: 'API key',
  needs: ['An Example Broker account', 'An API key with read access'],
  consentText: 'I agree that Example Broker: Stocks may use this key to read my holdings from Example Broker, and nothing else.',
  backfillLabel: 'Also bring today’s net worth snapshot in line (the broker shares no past holdings)',
  needsMailbox: false,
  backfillMaxDays: 1,
  setup: [
    {
      kind: 'guide',
      title: 'Get an API key',
      lead: 'Example Broker gives you a key to read your account. It takes a minute.',
      steps: ['Open Settings → API in Example Broker.', 'Create a key with read access, and copy it.'],
      links: [{ label: 'Example Broker settings', url: 'https://broker.example.com/settings/api' }],
    },
    { kind: 'fields', title: 'Your key', fields: [{ key: 'apiKey', label: 'API key', secret: true, help: 'From Example Broker → Settings → API.' }] },
  ],
  validateCredentials: (values) => (/^[A-Za-z0-9_-]{16,128}$/.test(values['apiKey'] ?? '') ? null : 'Enter the API key from Example Broker.'),

  async sync(ctx) {
    const res = await ctx.fetch(`${API}/holdings`, { headers: { Authorization: `Bearer ${ctx.credentials['apiKey'] ?? ''}` } })
    // A revoked key will not start working again: ask for it again, and do not retry until then
    if (res.status === 401 || res.status === 403) {
      return { statements: [], problems: ['Example Broker refused the API key.'], credentialsRefused: true }
    }
    if (!res.ok) return { statements: [], problems: ['Example Broker could not be read. Try again later.'] }
    return { statements: [parseExampleBrokerHoldings((await res.json()) as Parameters<typeof parseExampleBrokerHoldings>[0], new Date())], problems: [] }
  },
}
