// Stands in for Google's APIs inside the API process. Nothing leaves the machine.
import { readFileSync } from 'node:fs'
const DIR = new URL('.', import.meta.url)
const real = globalThis.fetch
const json = body => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
const b64 = buf => Buffer.from(buf).toString('base64url')
const mail = {
  'msg-dec': { month: '2026/12', date: '2026-12-05T09:30:00+05:30', subject: 'ICICI Bank Credit Card Statement for December 2026', pdf: 'dec', file: 'ICICI_CreditCard_Statement_Dec2026.pdf' },
  'msg-nov': { month: '2026/11', date: '2026-11-05T09:30:00+05:30', subject: 'ICICI Bank Credit Card Statement for November 2026', pdf: 'nov', file: 'ICICI_CreditCard_Statement_Nov2026.pdf' },
}
globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input)
  if (!/(^|\.)google(apis)?\.com$/.test(url.hostname)) return real(input, init)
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
    const after = url.searchParams.get('q').match(/after:(\d{4}\/\d{2})/)[1]
    return json({ messages: Object.entries(mail).filter(([, m]) => m.month === after).map(([id]) => ({ id })) })
  }
  const att = url.pathname.match(/messages\/(msg-\w+)\/attachments\//)
  if (att) return json({ data: b64(readFileSync(new URL(`${mail[att[1]].pdf}.pdf`, DIR))) })
  const id = url.pathname.split('/').pop(), m = mail[id]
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
