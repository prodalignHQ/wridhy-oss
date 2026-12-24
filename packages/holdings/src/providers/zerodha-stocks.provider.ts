import { createHash } from 'node:crypto'
import {
  HoldingsLoginError,
  HoldingsLoginRequiredError,
  type HoldingsProvider,
  type HoldingsStatement,
  type ParsedHolding,
} from '../types.js'

const KITE_API = 'https://api.kite.trade'
const KITE_LOGIN = 'https://kite.zerodha.com/connect/login'
const IST_OFFSET_MS = 330 * 60_000
const DAY_MS = 86_400_000

const round2 = (n: number) => Math.round(n * 100) / 100

/** Kite ends every access token at 6 AM IST on the next day (a regulatory rule), whenever it was issued. */
export function kiteSessionExpiry(now: Date): Date {
  const ist = new Date(now.getTime() + IST_OFFSET_MS)
  let t = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate(), 6, 0, 0) - IST_OFFSET_MS
  if (t <= now.getTime()) t += DAY_MS
  return new Date(t)
}

/** The `request_token` from the address Kite redirected to, or the token pasted on its own. */
export function extractRequestToken(input: string): string | null {
  const text = input.trim()
  if (!text) return null
  const fromQuery = /[?&]request_token=([^&#\s]+)/i.exec(text)
  if (fromQuery) return decodeURIComponent(fromQuery[1]!)
  // A bare token: letters and digits only, no address around it
  return /^[A-Za-z0-9]{8,64}$/.test(text) ? text : null
}

interface KiteHolding {
  tradingsymbol?: string
  isin?: string
  quantity?: number
  t1_quantity?: number
  collateral_quantity?: number
  average_price?: number
  last_price?: number
  close_price?: number
}

/**
 * Turns Kite's `/portfolio/holdings` rows into holdings. Pure, so it is tested without the network.
 *
 * What is owned is `quantity` (settled, T+2) plus `t1_quantity` (bought, not yet delivered) plus
 * `collateral_quantity` (pledged for margin: still the household's). The same ISIN listed twice
 * (two exchanges, or a pledged and a free lot) becomes one holding with a weighted average price.
 * Rows with nothing held, and rows without an ISIN, are dropped: Net Worth cannot match them.
 */
export function parseKiteHoldings(rows: readonly KiteHolding[], userId: string, asOf: Date): HoldingsStatement {
  const byIsin = new Map<string, { symbol: string; units: number; cost: number; price: number }>()
  for (const r of rows) {
    const isin = (r.isin ?? '').trim().toUpperCase()
    const symbol = (r.tradingsymbol ?? '').trim()
    const units = (r.quantity ?? 0) + (r.t1_quantity ?? 0) + (r.collateral_quantity ?? 0)
    if (!isin || !symbol || !(units > 0)) continue
    // A price of 0 happens for a suspended scrip: fall back to the last close, then what was paid
    const price = r.last_price || r.close_price || r.average_price || 0
    const prev = byIsin.get(isin)
    byIsin.set(isin, {
      symbol: prev?.symbol ?? symbol,
      units: (prev?.units ?? 0) + units,
      cost: (prev?.cost ?? 0) + units * (r.average_price ?? 0),
      price: prev?.price || price,
    })
  }
  const holdings: ParsedHolding[] = [...byIsin.entries()].map(([isin, h]) => ({
    assetClass: 'stock',
    name: h.symbol,
    isin,
    folio: null,
    schemeCode: h.symbol,
    account: `zerodha:${userId}`,
    units: h.units,
    nav: round2(h.price),
    invested: round2(h.cost),
    value: round2(h.units * h.price),
  }))
  return { asOf, holderName: null, holdings }
}

async function kiteJson(res: Response): Promise<any> {
  try {
    return await res.json()
  } catch {
    return null
  }
}

const headers = (extra: Record<string, string> = {}) => ({ 'X-Kite-Version': '3', ...extra })

interface Session {
  accessToken: string
  userId: string
  expiresAt: Date
}

// The session is kept beside the person's keys, in the same encrypted blob
const SESSION_KEYS = ['accessToken', 'sessionUserId', 'sessionExpiresAt']

function readSession(values: Readonly<Record<string, string>>): Session | null {
  const { accessToken, sessionUserId, sessionExpiresAt } = values
  if (!accessToken || !sessionUserId || !sessionExpiresAt) return null
  const expiresAt = new Date(sessionExpiresAt)
  // A minute of margin, so a token is not used as it dies
  if (!(expiresAt.getTime() > Date.now() + 60_000)) return null
  return { accessToken, userId: sessionUserId, expiresAt }
}

const withoutSession = (values: Readonly<Record<string, string>>) =>
  Object.fromEntries(Object.entries(values).filter(([k]) => !SESSION_KEYS.includes(k)))

/** Turns what the login returned (the address Kite redirected to, or its token) into a session. */
async function exchangeToken(credentials: Readonly<Record<string, string>>, loginResult: string, doFetch: typeof fetch): Promise<Session> {
  const requestToken = extractRequestToken(loginResult)
  if (!requestToken) {
    throw new HoldingsLoginError('Paste the address Zerodha sent you to after login. It contains request_token=…')
  }
  const apiKey = credentials['apiKey'] ?? ''
  const checksum = createHash('sha256').update(apiKey + requestToken + (credentials['apiSecret'] ?? '')).digest('hex')
  const res = await doFetch(`${KITE_API}/session/token`, {
    method: 'POST',
    headers: headers({ 'Content-Type': 'application/x-www-form-urlencoded' }),
    body: new URLSearchParams({ api_key: apiKey, request_token: requestToken, checksum }),
  })
  const json = await kiteJson(res)
  const token = json?.data?.access_token
  const userId = json?.data?.user_id
  if (!res.ok || typeof token !== 'string' || typeof userId !== 'string') {
    // The one-time token lives a few minutes and works once; a wrong secret fails the checksum
    throw new HoldingsLoginError(
      /checksum/i.test(String(json?.message ?? ''))
        ? 'Zerodha refused the API secret. Check the API key and secret, then log in again.'
        : 'Zerodha did not accept that login. It works once and only for a few minutes: log in again and paste the new address.'
    )
  }
  return { accessToken: token, userId, expiresAt: kiteSessionExpiry(new Date()) }
}

async function fetchHoldings(credentials: Readonly<Record<string, string>>, session: Session, doFetch: typeof fetch): Promise<HoldingsStatement> {
  const res = await doFetch(`${KITE_API}/portfolio/holdings`, {
    headers: headers({ Authorization: `token ${credentials['apiKey'] ?? ''}:${session.accessToken}` }),
  })
  const json = await kiteJson(res)
  if (res.status === 403 || json?.error_type === 'TokenException') throw new HoldingsLoginRequiredError()
  if (!res.ok || !Array.isArray(json?.data)) throw new HoldingsLoginError('Zerodha could not be read. Try again later.')
  return parseKiteHoldings(json.data as KiteHolding[], session.userId, new Date())
}

/**
 * Stocks held at Zerodha, read with the household's own Kite Connect app (an API key and secret
 * from developers.kite.trade). Kite only issues a token after the person logs in at
 * kite.zerodha.com, and it stops working at 6 AM the next day, so each day's first sync starts
 * with a login: the person is sent to Kite, signs in, and Kite sends them back to the app's callback page with the token.
 *
 * Kite offers no past holdings, so backfill cannot rebuild history from this source.
 */
export const zerodhaStocksProvider: HoldingsProvider = {
  id: 'zerodha-stocks',
  displayName: 'Zerodha: Stocks',
  description:
    'Reads your Zerodha holdings through the Kite Connect API and updates your stocks in Net Worth with the latest quantity, average price and last traded price.',
  assetClass: 'stock',
  coverage: 'account',
  howItWorks: 'Reads your holdings from Zerodha directly. Zerodha only keeps a login for a day, so each day starts with a quick sign-in.',
  readsFrom: 'account',
  credentialsNoun: 'API keys',
  needs: ['A Zerodha account', 'A Kite Connect app of your own (about 2 minutes to create)'],
  consentText:
    'I agree that Zerodha: Stocks may use these keys to read my holdings from my Zerodha account, and nothing else (it never places orders). I can withdraw this at any time.',
  backfillLabel:
    'Also bring today’s net worth snapshot in line (Zerodha shares no past holdings, so older snapshots stay as they are)',
  needsMailbox: false,
  // Only the snapshot of the same day: a broker cannot say what was held before today
  backfillMaxDays: 1,
  setup: [
    {
      kind: 'guide',
      title: 'Create your Kite Connect app',
      lead: 'Zerodha only shares your holdings with an app you register yourself. It takes about 2 minutes, once.',
      steps: [
        'Open the Kite developer console and sign in with your Zerodha login.',
        'Choose “Create new app” and pick the “Connect” type.',
        'Paste the redirect URL below into the “Redirect URL” box, and save. It brings you back here after you sign in.',
        'Keep the page open: the next screen needs the API key and secret it shows.',
      ],
      copy: [{ label: 'Redirect URL', value: '{callbackUrl}' }],
      note: 'Zerodha charges a monthly fee for Kite Connect access. This app never places orders.',
      links: [{ label: 'Open the Kite developer console', url: 'https://developers.kite.trade/apps' }],
    },
    {
      kind: 'fields',
      title: 'Paste your app’s keys',
      fields: [
        { key: 'apiKey', label: 'API key', help: 'From your app at developers.kite.trade.' },
        { key: 'apiSecret', label: 'API secret', secret: true, help: 'Stored encrypted. Only used to sign the daily login.' },
      ],
    },
  ],
  validateCredentials(values) {
    const ok = (v: string | undefined) => /^[A-Za-z0-9]{6,64}$/.test(v ?? '')
    if (!ok(values['apiKey'])) return 'Enter the API key of your Kite Connect app.'
    if (!ok(values['apiSecret'])) return 'Enter the API secret of your Kite Connect app.'
    return null
  },
  login: {
    label: 'Log in to Zerodha',
    help: 'You sign in on Zerodha and it brings you straight back here. Kite only asks for this once a day.',
    url: (credentials) => `${KITE_LOGIN}?v=3&api_key=${encodeURIComponent(credentials['apiKey'] ?? '')}`,
  },
  async sync(ctx) {
    const needLogin = (credentials?: Record<string, string>) => ({
      statements: [],
      problems: [`Log in to Zerodha for ${ctx.owner.name} to sync. Zerodha only keeps a login for a day.`],
      loginRequired: true,
      ...(credentials ? { credentials } : {}),
    })
    let credentials: Record<string, string> = { ...ctx.credentials }
    let session = readSession(credentials)
    try {
      if (ctx.loginResult) {
        session = await exchangeToken(credentials, ctx.loginResult, ctx.fetch)
        credentials = {
          ...credentials,
          accessToken: session.accessToken,
          sessionUserId: session.userId,
          sessionExpiresAt: session.expiresAt.toISOString(),
        }
      }
      if (!session) return needLogin()
      const statement = await fetchHoldings(credentials, session, ctx.fetch)
      // Keep the new session for the rest of the day
      return { statements: [statement], problems: [], ...(ctx.loginResult ? { credentials } : {}) }
    } catch (err) {
      // Logged out elsewhere, or expired early: forget the dead token so it is not tried again
      if (err instanceof HoldingsLoginRequiredError) return needLogin(withoutSession(credentials))
      if (err instanceof HoldingsLoginError) return { statements: [], problems: [`${ctx.owner.name}: ${err.message}`] }
      throw err
    }
  },
}
