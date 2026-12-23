// Stands in for Google's APIs inside the API process. Nothing leaves the machine.
import { readFileSync } from 'node:fs'
const DIR = new URL('.', import.meta.url)
const json = body => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
const b64 = buf => Buffer.from(buf).toString('base64url')
const mail = {
  'msg-dec': { month: '2026/12', date: '2026-12-05T09:30:00+05:30', subject: 'ICICI Bank Credit Card Statement for December 2026', pdf: 'dec', file: 'ICICI_CreditCard_Statement_Dec2026.pdf' },
  'msg-nov': { month: '2026/11', date: '2026-11-05T09:30:00+05:30', subject: 'ICICI Bank Credit Card Statement for November 2026', pdf: 'nov', file: 'ICICI_CreditCard_Statement_Nov2026.pdf' },
}
const orderMail = {
  'msg-swiggy': {
    vendor: 'swiggy.in',
    date: '2026-12-05T19:45:00+05:30',
    from: 'Swiggy <noreply@swiggy.in>',
    subject: 'Your Swiggy order was delivered',
    html: `<div>ORDER JOURNEY</div><div>Third Wave Coffee</div><div>12th Main, Indiranagar, Bengaluru</div><div>Dec 5, 2026 7:45 PM</div><div>Order ID: 192837465012</div><div>BILL DETAILS</div><div>Cold Brew Tonic x 2</div><div>₹480.00</div><div>Avocado Sourdough Toast x 2</div><div>₹790.00</div><div>Delivery Fee</div><div>₹45.00</div><div>Platform Fee</div><div>₹10.00</div><div>Taxes &amp; Charges</div><div>₹95.00</div><div>Paid Via UPI</div><div>₹1420.00</div><div>Disclaimer</div>`,
  },
  'msg-zomato': {
    vendor: 'zomato.com',
    date: '2026-12-09T21:15:00+05:30',
    from: 'Zomato <noreply@zomato.com>',
    subject: 'Your Zomato order from Biryani Blues',
    html: `<div>ORDER ID: 6543210987</div><div>Delivered</div><div>Biryani Blues</div><div>Koramangala 4th Block, Bengaluru</div><div>2 x Hyderabadi Chicken Dum Biryani</div><div>1 x Mirchi Ka Salan</div><div>1 x Gulab Jamun (2 pcs)</div><div>Total paid - ₹1650.00</div>`,
  },
}
const casMail = {
  'msg-cas': { date: '2026-12-02T08:10:00+05:30', subject: 'CDSL Consolidated Account Statement (CAS) across all your demat accounts for November 2026', pdf: 'cas', file: 'CAS_Nov2026.pdf' },
}
// Stands in for Zerodha's Kite Connect API: the stocks the demo account holds there
const kiteHoldings = [
  { tradingsymbol: 'RELIANCE', isin: 'INE002A01018', quantity: 25, t1_quantity: 0, collateral_quantity: 0, average_price: 2410.5, last_price: 1425.3 },
  { tradingsymbol: 'INFY', isin: 'INE009A01021', quantity: 40, t1_quantity: 0, collateral_quantity: 0, average_price: 1380.0, last_price: 1890.7 },
  { tradingsymbol: 'HDFCBANK', isin: 'INE040A01034', quantity: 30, t1_quantity: 0, collateral_quantity: 0, average_price: 1520.25, last_price: 1745.9 },
]
const real = globalThis.fetch
const kiteFetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input)
  if (url.hostname !== 'api.kite.trade') return real(input, init)
  console.log('[mock-kite]', url.pathname)
  await new Promise(r => setTimeout(r, 600))
  if (url.pathname === '/session/token') return json({ status: 'success', data: { access_token: 'demo-kite-token', user_id: 'DM1234' } })
  if (url.pathname === '/portfolio/holdings') return json({ status: 'success', data: kiteHoldings })
  return new Response('not mocked', { status: 404 })
}
globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input)
  if (!/(^|\.)google(apis)?\.com$/.test(url.hostname)) return kiteFetch(input, init)
  console.log('[mock-google]', url.pathname)
  await new Promise(r => setTimeout(r, 500))
  if (url.hostname === 'oauth2.googleapis.com') {
    const rawBody = init?.body ? String(init.body) : ''
    const isSecond = rawBody.includes('demo-code-2')
    return json({ access_token: isSecond ? 'demo-access-2' : 'demo-access', refresh_token: 'demo-refresh', expires_in: 3600 })
  }
  const authHeader = init?.headers && (init.headers instanceof Headers ? init.headers.get('Authorization') : init.headers['Authorization'] || init.headers['authorization']) || ''
  const isSecondInbox = String(authHeader).includes('demo-access-2')
  if (url.pathname === '/oauth2/v2/userinfo') return json({ email: isSecondInbox ? 'rori@wridhy.io' : 'demo@wridhy.io' })
  if (url.pathname === '/gmail/v1/users/me/messages') {
    if (isSecondInbox) return json({ messages: [] })
    const q = url.searchParams.get('q') || ''
    if (q.includes('swiggy.in') || q.includes('zomato.com')) {
      return json({ messages: Object.entries(orderMail).filter(([, m]) => q.includes(m.vendor)).map(([id]) => ({ id })) })
    }
    if (q.includes('cdslstatement.com')) return json({ messages: Object.keys(casMail).map(id => ({ id })) })
    const after = q.match(/after:(\d{4}\/\d{2})/)?.[1]
    return json({ messages: Object.entries(mail).filter(([, m]) => m.month === after).map(([id]) => ({ id })) })
  }
  const att = url.pathname.match(/messages\/(msg-\w+)\/attachments\//)
  if (att) return json({ data: b64(readFileSync(new URL(`${(mail[att[1]] ?? casMail[att[1]]).pdf}.pdf`, DIR))) })
  const id = url.pathname.split('/').pop()
  if (orderMail[id]) {
    const om = orderMail[id]
    return json({
      internalDate: String(Date.parse(om.date)),
      snippet: om.subject,
      payload: {
        headers: [{ name: 'Subject', value: om.subject }, { name: 'From', value: om.from }],
        parts: [{ mimeType: 'text/html', body: { data: b64(om.html) } }],
      },
    })
  }
  if (casMail[id]) {
    const cm = casMail[id]
    return json({
      internalDate: String(Date.parse(cm.date)),
      snippet: 'Your Consolidated Account Statement is attached (demo data).',
      payload: {
        headers: [{ name: 'Subject', value: cm.subject }, { name: 'From', value: 'CDSL <eCAS@cdslstatement.com>' }],
        parts: [
          { mimeType: 'text/plain', body: { data: b64('Your Consolidated Account Statement is attached (demo data).') } },
          { filename: cm.file, mimeType: 'application/pdf', body: { attachmentId: `att-${id}`, size: 52000 } },
        ],
      },
    })
  }
  const m = mail[id]
  if (!m) return new Response('not mocked', { status: 404 })
  return json({
    internalDate: String(Date.parse(m.date)),
    snippet: 'Your ICICI Bank Sapphiro credit card statement ending 8012 is attached.',
    payload: {
      headers: [{ name: 'Subject', value: m.subject }, { name: 'From', value: 'ICICI Bank <credit_cards@icicibank.com>' }],
      parts: [
        { mimeType: 'text/plain', body: { data: b64('Your ICICI Bank Sapphiro credit card statement ending 8012 is attached.') } },
        { filename: m.file, mimeType: 'application/pdf', body: { attachmentId: `att-${id}`, size: 41000 } },
      ],
    },
  })
}
