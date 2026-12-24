// The walkthrough, chapter by chapter. `node story.mjs <id>` records one chapter;
// `node story.mjs` lists the ids in order. Each chapter carries on from the data
// and the login the one before it left behind.
import fs from 'node:fs'
import { open, BASE } from './record.mjs'

const EMAIL = 'demo@wridhy.io'
const PASSWORD = 'password123'

const chapters = []
const chapter = (id, meta, path, run) => chapters.push({ id, meta, path, run })

const pop = p => p.locator('[data-slot=popover-content]').last()
const dialog = p => p.getByRole('dialog').last()
const profile = t => t.click(t.p.getByText(EMAIL).first(), 900)
// Rows and a dropdown can say "Uncategorized" too: the toggle is the button before "More"
const uncategorizedToggle = p => p.getByRole('button', { name: 'More', exact: true }).locator('xpath=preceding::button[1]')
const closeDialog = t => t.click(t.p.getByRole('dialog').getByRole('button', { name: /Close/ }).last(), 800)

// Pages that stand in for Google's and Zerodha's, clearly labelled as such
const standIn = (title, body) => `<!doctype html><body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#eef0f4;font-family:system-ui">
  <div style="background:#fff;border:2px dashed #9aa3b5;border-radius:18px;padding:44px 52px;width:560px">
  <div style="font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#8a6100;background:#fff3cd;display:inline-block;padding:5px 10px;border-radius:6px">Demo stand-in</div>
  <h2 style="margin:18px 0 6px">${title}</h2>${body}</div></body>`
const button = (href, label) =>
  `<a href="${href}" style="display:inline-block;margin-top:14px;background:#0b1533;color:#fff;text-decoration:none;padding:13px 34px;border-radius:10px;font-weight:600">${label}</a>`

async function stubExternalSites(t) {
  await t.ctx.route('https://accounts.google.com/**', route => {
    const q = new URL(route.request().url()).searchParams
    const back = `${q.get('redirect_uri')}?code=demo-code&state=${encodeURIComponent(q.get('state'))}`
    route.fulfill({ contentType: 'text/html; charset=utf-8', body: standIn("Google's consent screen appears here", `<p style="color:#555;line-height:1.6">Wridhy asks for two permissions:<br>• Read-only access to Gmail<br>• Your email address</p>${button(back, 'Allow')}`) })
  })
  await t.ctx.route('https://developers.kite.trade/**', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: standIn("Zerodha's developer console appears here", `<p style="color:#555;line-height:1.6">Your Kite Connect app, created with the redirect URL from Wridhy:</p>
    <table style="width:100%;font-size:15px;line-height:2.2"><tr><td style="color:#666">API key</td><td><code>demoKiteKey123</code></td></tr><tr><td style="color:#666">API secret</td><td><code>demoKiteSecret456</code></td></tr></table>`) }))
  await t.ctx.route('https://kite.zerodha.com/**', route => {
    const back = `${BASE}/holdings/callback?action=login&type=login&status=success&request_token=demoRequestToken789`
    route.fulfill({ contentType: 'text/html; charset=utf-8', body: standIn("Zerodha's login page appears here", `<p style="color:#555;line-height:1.6">You sign in on Zerodha, and it sends you back.<br>Wridhy never sees your password.</p>${button(back, 'Log in')}`) })
  })
}

// ─── 1. Household ───────────────────────────────────────────────────────────
chapter('household', { title: 'Set up your household', sub: 'One login to start, then everyone you share money with' }, '/signup', async t => {
  const { p, say, hush, click, type, wait, shot, wide, fast, cut, btn } = t
  await say('Wridhy runs on your own computer. Start by creating your login', 1200)
  await shot(p.locator('form').first(), { zoom: 1.4 })
  await fast(1.5, async () => {
    await type(p.locator('#name'), 'Pran')
    await type(p.locator('#email'), EMAIL)
    await type(p.locator('#password'), PASSWORD)
    await type(p.locator('#confirmPassword'), PASSWORD)
  })
  await click(btn('Sign up', true), 300)
  await p.waitForURL('**/signup-success**')
  await t.settle()
  wide()
  await say('Confirm your email with the link Wridhy sends', 2000)
  // The demo server prints mail to its log instead of sending it
  await cut(async () => {
    const link = fs.readFileSync(process.env.API_LOG, 'utf8').match(/http:\/\/localhost:3001\/api\/auth\/verify-email\?token=[^\s"<]+/g)?.at(-1)
    if (!link) throw new Error('No verification link in the API log')
    await p.request.get(link, { maxRedirects: 0 })
  })
  await click(p.getByRole('link', { name: 'Go to login' }), 700)
  await shot(p.locator('form').first(), { zoom: 1.35 })
  await type(p.locator('input[type=password]'), PASSWORD)
  await click(p.locator('button[type=submit]'), 300)
  await p.waitForURL('**/dashboard')
  await t.settle()
  wide()
  await say('Your household is ready, with default categories and rules', 2400)

  await say('Now add the people you share money with', 500)
  await profile(t)
  const d = p.getByRole('dialog')
  await click(d.getByRole('button', { name: 'Household', exact: true }), 900)
  await shot(d.first(), { zoom: 1.35, pad: 24 })
  await click(d.getByRole('button', { name: /Add Person/ }).first(), 700)
  const form = dialog(p)
  await type(form.locator('input').first(), 'Rori')
  await click(form.getByRole('button', { name: /Save|Add|Create/ }).last(), 1600)
  await say('They can have their own login too, with an invite link', 900)
  await click(btn('Link Profile'), 1000)
  await shot(dialog(p), { zoom: 1.45 })
  await wait(2000)
  await click(btn('Done', true), 700)
  wide()
  await closeDialog(t)
  hush()
})

// ─── 2. Banks and cards ─────────────────────────────────────────────────────
chapter('accounts', { title: 'Add your banks and cards', sub: 'A one-time step, so statements find their account' }, '/dashboard', async t => {
  const { p, say, hush, click, type, wait, shot, wide, fast, btn } = t
  await say('Add the accounts your statements come from', 1200)
  await click(btn('Add Account'), 900)
  let d = dialog(p)
  await shot(d, { zoom: 1.4 })
  await click(d.getByText('Savings Account', { exact: true }).first(), 700)
  await click(d.getByText('HDFC Bank').first(), 900)
  await shot(dialog(p), { zoom: 1.35, pad: 20 })
  await say('Only the first and last four digits are needed', 300)
  await fast(1.4, async () => {
    await type(d.locator('#savings-first4'), '5010')
    await type(d.locator('#savings-last4'), '4826')
    await type(d.locator('#savings-nickname'), 'HDFC Salary & Savings')
  })
  await click(d.getByRole('button', { name: /Next/ }), 1100)
  await click(d.getByRole('button', { name: 'Done', exact: true }), 2000)
  wide()
  await wait(600)

  await profile(t)
  await click(p.getByRole('dialog').getByRole('button', { name: 'Banks & Cards' }), 900)
  await click(btn('Add Account'), 800)
  d = dialog(p)
  await shot(d, { zoom: 1.4 })
  await click(d.getByText('Credit Card', { exact: true }).first(), 600)
  await click(d.getByText('ICICI Bank').first(), 900)
  await shot(dialog(p), { zoom: 1.35, pad: 20 })
  await say('Cards too. Choose who holds each one', 300)
  await fast(1.4, async () => {
    await type(d.getByLabel('First 4 digits'), '4315')
    await type(d.getByLabel('Last 4 digits'), '8012')
    await type(d.locator('#accountName'), 'ICICI Sapphiro Credit Card')
  })
  await click(d.getByRole('radio', { name: 'Rori' }), 900)
  await click(d.getByRole('button', { name: /Next/ }), 1100)
  await click(d.getByRole('button', { name: 'Done', exact: true }), 2200)
  wide()
  await say('Accounts are grouped by who holds them', 2200)
  await closeDialog(t)
  hush()
})

// ─── 3. Connections ─────────────────────────────────────────────────────────
chapter('connect', { title: 'Connect your sources', sub: 'Gmail, food delivery, mutual funds and stocks, set up once' }, '/dashboard', async t => {
  const { p, ctx, say, hush, click, type, wait, shot, wide, fast, btn, nav, scroll, switchTo, settle } = t
  await stubExternalSites(t)
  await profile(t)
  await click(p.getByRole('dialog').getByRole('button', { name: 'Connectors' }), 900)
  await shot(p.getByRole('dialog').first(), { zoom: 1.3, pad: 16 })
  await say('Connect Gmail once, with read-only access', 1200)
  await click(btn('Connect Gmail'), 900)
  wide()
  await wait(1200)
  await click(p.getByRole('link', { name: 'Allow' }), 1600)
  await settle()
  await shot(p.getByRole('dialog').first(), { zoom: 1.3, pad: 16 })
  await say('Gmail is connected. Statements can now be fetched from your inbox', 2000)

  await click(p.getByRole('dialog').getByRole('button', { name: 'Food Delivery Orders' }), 1000)
  await say('Optional: read Swiggy and Zomato order emails for item details', 400)
  const switches = p.getByRole('dialog').getByRole('switch')
  await click(switches.nth(0), 800)
  await click(switches.nth(1), 1600)

  await click(p.getByRole('dialog').getByRole('button', { name: 'Investments' }), 1000)
  const dlg = () => dialog(p)
  const row = which => p.getByRole('dialog').first().getByText(/\(you\)/)[which]().locator('xpath=ancestor::div[contains(@class,"justify-between")][1]')
  await say('Mutual funds come from the monthly CDSL statement (CAS)', 300)
  await click(p.getByRole('switch', { name: /CDSL/ }), 1100)
  await click(row('first').getByRole('button', { name: 'Set up' }), 1000)
  await shot(dlg(), { zoom: 1.4 })
  await click(dlg().getByRole('button', { name: 'Get started' }), 700)
  await click(dlg().getByRole('button', { name: 'Continue' }), 700)
  await say('Your PAN opens the locked statement. It is stored encrypted', 300)
  await fast(1.4, () => type(dlg().getByLabel(/^PAN for/), 'ABCDE1234F'))
  await click(dlg().getByRole('button', { name: 'Continue' }), 700)
  await shot(dlg(), { zoom: 1.4 })
  await say('You agree to exactly what is read, and can withdraw it any time', 500)
  await click(dlg().getByRole('checkbox').first(), 1500)
  await click(dlg().getByRole('button', { name: /Allow and sync/ }), 3000)
  await shot(dlg(), { zoom: 1.4 })
  await say('Your mutual funds are read from the statement', 2600)
  await click(dlg().getByRole('button', { name: 'Done' }), 900)

  await shot(p.getByRole('dialog').first(), { zoom: 1.3, pad: 16 })
  await say('Zerodha stocks are read with your own Kite Connect app', 400)
  await click(p.getByRole('switch', { name: /Zerodha/ }), 1100)
  await click(row('last').getByRole('button', { name: 'Set up' }), 1000)
  await shot(dlg(), { zoom: 1.4 })
  await click(dlg().getByRole('button', { name: 'Get started' }), 700)
  await say('Create the app on Zerodha with the redirect URL shown here', 2200)
  const popup = ctx.waitForEvent('page')
  await click(dlg().locator('a[href^="https://developers.kite.trade"]'), 900)
  const consolePage = await popup
  await consolePage.waitForLoadState('networkidle')
  const main = p
  await switchTo(consolePage)
  await say('It gives you an API key and secret', 2400)
  await switchTo(main)
  await consolePage.close()
  await shot(dlg(), { zoom: 1.4 })
  await click(dlg().getByRole('button', { name: 'Continue' }), 700)
  await say('Paste them here. The secret is stored encrypted', 200)
  await fast(1.6, async () => {
    await type(dlg().getByLabel(/^API key for/), 'demoKiteKey123')
    await type(dlg().getByLabel(/^API secret for/), 'demoKiteSecret456')
  })
  await click(dlg().getByRole('button', { name: 'Continue' }), 700)
  await shot(dlg(), { zoom: 1.4 })
  await say('Zerodha is only ever read from. Wridhy never places orders', 300)
  await click(dlg().getByRole('checkbox').first(), 1400)
  await click(dlg().getByRole('button', { name: /Allow and continue/ }), 1200)
  await say('A quick sign-in on Zerodha, and your stocks are read', 400)
  await click(dlg().getByRole('button', { name: 'Log in to Zerodha' }), 1400)
  wide()
  await click(p.getByRole('link', { name: 'Log in' }), 1600)
  await settle()
  await dlg().getByText(/added|updated/i).first().waitFor({ timeout: 20000 })
  await shot(dlg(), { zoom: 1.4 })
  await wait(2200)
  await click(dlg().getByRole('button', { name: 'Done' }), 1400)
  wide()
  const close = p.getByRole('dialog').getByRole('button', { name: /Close/ })
  if (await close.count()) await click(close.last(), 800)

  await nav('/networth')
  await say('Funds and stocks are now in Net Worth, without typing them in', 2000)
  await scroll(650, 2000)
  await wait(1800)
  hush()
})

// ─── 4. Statements ──────────────────────────────────────────────────────────
chapter('import', { title: 'Import your statements', sub: 'From Gmail, or from a file you downloaded' }, '/statements', async t => {
  const { p, say, hush, click, type, wait, shot, wide, fast, btn, nav, hover, scroll } = t
  await say('Scan a month of email for statement PDFs', 1500)
  await click(btn(/Scan Gmail/), 2400)
  const d = p.getByRole('dialog')
  await shot(d.first(), { zoom: 1.35, pad: 24 })
  await say('Each PDF is matched to one of your accounts', 2400)
  await click(d.getByRole('button', { name: /Import Selected/ }), 2400)
  await shot(d.first(), { zoom: 1.4, pad: 20 })
  await say('Locked PDFs ask for their password', 900)
  await fast(1.3, () => type(d.getByPlaceholder('PDF password'), 'demo1234'))
  await say('It can be saved, encrypted, for next time', 1400)
  await click(d.getByRole('button', { name: /Import Selected/ }), 2800)
  await shot(d.first(), { zoom: 1.35, pad: 24 })
  await wait(1200)
  await click(d.getByRole('button', { name: 'Close' }).first(), 900)
  wide()

  const month = p.getByLabel('Select month to scan Gmail')
  await hover(month)
  await month.fill('2026-11')
  await wait(700)
  await click(btn(/Scan Gmail/), 2200)
  await shot(d.first(), { zoom: 1.35, pad: 24 })
  await say('Other months open with the saved password', 800)
  await click(d.getByRole('button', { name: /Import Selected/ }), 2800)
  await click(d.getByRole('button', { name: 'Close' }).first(), 900)
  wide()

  await say('Or upload a CSV, Excel or PDF file yourself', 700)
  await click(btn('Upload Statement'), 700)
  await shot(dialog(p), { zoom: 1.3, pad: 24 })
  await click(p.locator('#account-select-trigger'), 500)
  await click(p.getByRole('option', { name: /HDFC Salary/ }), 500)
  await hover(p.getByText('Drop your bank statement here'))
  await wait(500)
  await p.locator('input[type=file]').setInputFiles('HDFC_Statement_Dec2026.xlsx')
  await wait(1200)
  await shot(dialog(p), { zoom: 1.3, pad: 16 })
  await say('Preview every row before anything is saved', 2400)
  await click(btn(/Confirm Import/), 2200)
  wide()
  await say('Imported, categorised and filed by month. Duplicates are skipped', 2600)
  await say('Swiggy and Zomato details are added from your email as you import', 2400)

  await nav('/transactions')
  const search = p.getByPlaceholder('Filter by description...')
  await type(search, 'swiggy', { after: 900 })
  await say('See the restaurant, the items and the bill behind a payment', 400)
  const info = btn('Order details from Swiggy')
  await click(info, 900)
  await shot(pop(p), { zoom: 1.5, pad: 90 })
  await wait(2800)
  await p.keyboard.press('Escape')
  wide()
  await wait(700)
  hush()
})

// ─── 5. Rules ───────────────────────────────────────────────────────────────
chapter('rules', { title: 'Teach it once with a rule', sub: 'Create the rule, then apply it to what you already have' }, '/transactions', async t => {
  const { p, say, hush, click, type, wait, shot, wide, fast, btn, nav, scroll } = t
  await say('Most spends are categorised on import. A few are not', 1400)
  await click(uncategorizedToggle(p), 1200)
  await shot(p.locator('tbody'), { zoom: 1.3, pad: 10 })
  await say('No default rule knows what Cult.fit is', 2600)
  wide()

  await nav('/rules')
  await click(btn('New Rule'), 800)
  const d = p.getByRole('dialog')
  await shot(d.first(), { zoom: 1.35, pad: 16 })
  await say('Match on the description or the amount', 500)
  await fast(1.2, () => type(d.getByPlaceholder('NETFLIX'), 'CULTFIT'))
  // The dialog grows as the preview arrives: wait, so the next click lands
  await d.getByText(/\d+ match/).waitFor()
  await wait(800)
  await click(d.getByText('Then Assign Category').locator('..').locator('button').first(), 700)
  await click(pop(p).getByText('Health', { exact: true }), 1100)
  await say('Preview the matching transactions before saving', 2600)
  await click(d.getByRole('button', { name: 'Create Rule' }), 1600)
  wide()
  await say('Rent, electricity and groceries, the same way', 500)
  await fast(2.4, async () => {
    for (const [value, category] of [['LANDLORD', 'Utilities'], ['BESCOM', 'Utilities'], ['BIGBASKET', 'Food & Dining']]) {
      await click(btn('New Rule'), 600)
      await type(d.getByPlaceholder('NETFLIX'), value)
      await d.getByText(/\d+ match/).waitFor()
      await wait(700)
      await click(d.getByText('Then Assign Category').locator('..').locator('button').first(), 500)
      await click(pop(p).getByText(category, { exact: true }), 700)
      await click(d.getByRole('button', { name: 'Create Rule' }), 1100)
    }
  })
  await say('Now apply them to everything still uncategorised', 700)
  await click(btn('Re-apply Rules'), 900)
  const confirm = p.getByRole('dialog').getByRole('button', { name: /Re-?apply|Confirm|Yes/ })
  if (await confirm.count()) await click(confirm.last(), 900)
  const toast = p.getByText(/Updated \d+ transaction/).first()
  await shot(toast, { zoom: 1.6, pad: 120 })
  await wait(2000)
  wide()

  await nav('/transactions')
  // The filter from before is still on: switch it off to see everything again
  await click(uncategorizedToggle(p), 900)
  const search = p.getByPlaceholder('Filter by description...')
  await type(search, 'cultfit', { after: 900 })
  await shot(p.locator('tbody'), { zoom: 1.3, pad: 10 })
  await say('All filed under Health, and future imports will be too', 2800)
  wide()
  hush()
})

// ─── 6. Invoice ─────────────────────────────────────────────────────────────
chapter('invoice', { title: 'Settle up with an invoice', sub: 'Pool a month, split the spends, see who owes whom' }, '/invoices', async t => {
  const { p, say, hush, click, wait, shot, wide, btn, scroll, hover } = t
  await say('An invoice pools a month of statements for settling up', 1600)
  await click(btn('Create Draft'), 900)
  await say('Choose the month and the statements to include', 2200)
  await click(p.getByRole('button', { name: 'Create Draft' }).last(), 1800)
  await say('Spends nobody is assigned to are flagged', 300)
  await click(btn(/^Unassigned \(/), 1200)

  const owner = text => p.locator('tbody tr').filter({ hasText: text }).first().locator('td').nth(4).locator('button').first()
  const assign = async (text, people) => {
    await click(owner(text), 700)
    await shot(pop(p), { zoom: 1.4, pad: 140 })
    for (const name of people) await click(pop(p).getByText(name, { exact: true }), 500)
    await click(btn('Apply', true), 1200)
  }
  await say('Split a shared expense between you', 300)
  await assign(/BIGBASKET/i, ['Pran', 'Rori'])
  wide()
  await say('Or mark what you paid for someone else', 300)
  await assign(/MYNTRA SPORTSWEAR/i, ['Rori'])
  wide()
  await say('Assign the rest to whoever holds each account', 300)
  await click(btn('Assign rest to account holders'), 1600)
  await shot(dialog(p), { zoom: 1.4 })
  await wait(900)
  await click(btn('Assign', true), 1800)
  wide()
  await click(btn(/^All \(/), 900)
  await say('Generate the invoice when it looks right', 400)
  await click(btn(/Generate Invoice/), 2000)

  await say("The analysis shows each person's share", 200)
  await click(p.getByText('Analysis', { exact: true }).first(), 1500)
  await scroll(520, 2600)
  await wait(900)
  await scroll(-520, 900)
  const settle = p.getByRole('heading', { name: 'Settle Up' })
  await hover(settle)
  await scroll(900, 2200)
  await settle.scrollIntoViewIfNeeded()
  await wait(500)
  await say('Settle Up says who pays whom', 500)
  await shot([settle, p.locator('details summary').first()], { zoom: 1.5, pad: 70 })
  await wait(1600)
  await say('Open an amount to see the transactions behind it', 300)
  await click(p.locator('details summary').first(), 2600)
  wide()
  await scroll(-2400, 1400)
  await say('Then export it and share it', 300)
  await click(btn(/Export/), 700)
  await shot([btn(/Export/), p.getByRole('menu').first()], { zoom: 1.5, pad: 90 })
  await wait(2000)
  await p.keyboard.press('Escape')
  wide()
  await wait(500)
  hush()
})

// ─── 7. A year in ───────────────────────────────────────────────────────────
// run.sh swaps in the demo seed before this chapter: the same two people, with a
// year of statements behind them.
chapter('insights', { title: 'A year in', sub: 'The same two people, with a year of demo statements' }, '/dashboard', async t => {
  const { p, say, hush, click, wait, shot, wide, btn, nav, scroll, hover, moveTo } = t
  await say('The month at a glance: spending and household net worth', 1600)
  await hover(p.getByText('Spent in December').first())
  await wait(1400)
  await hover(p.getByText('Household Net Worth').first())
  await wait(1400)
  await scroll(420, 1400)
  await wait(1400)
  await scroll(-420, 1000)

  await nav('/insights')
  await say('Insights: income, spending, investments and net flow', 2400)
  await say('Income against spending, month by month', 300)
  await scroll(280, 900)
  await shot(p.locator('.recharts-wrapper').first(), { zoom: 1.3, pad: 40 })
  for (const x of [420, 640, 860, 1080, 1250]) {
    await moveTo(x, 520, 450)
    await wait(300)
  }
  wide()
  await say('Each category against last month and its 12-month average', 300)
  await scroll(520, 1600)
  await wait(2200)
  await hover(p.getByText('Average Spending (12 mo.)'))
  await wait(1600)
  await scroll(-800, 1100)
  await say('Look at the household, or one person', 300)
  await click(btn('Pran', true), 1600)
  await click(btn('Pran', true), 500)
  await click(btn('Rori', true), 1600)
  await click(btn('Rori', true), 600)

  await nav('/networth')
  await say('Net worth, and how much of it is easy to liquidate', 2400)
  await scroll(800, 2200)
  await wait(1000)
  await scroll(900, 2200)
  await say('Twelve months of history, one snapshot at a time', 2200)

  await nav('/salary-progress')
  await click(btn('Pran', true), 600)
  await say('Salary progress across every job and revision', 1400)
  await scroll(450, 1800)
  await wait(900)
  await nav('/income-growth')
  await click(btn('Pran', true), 600)
  await say('And income and tax paid, year after year', 2400)

  await nav('/dashboard')
  await say('Someone looking over your shoulder? Privacy mode hides the numbers', 600)
  await click(btn('Toggle privacy mode'), 2200)
  await click(btn('Toggle privacy mode'), 900)
  await say('Light or dark, as you like', 400)
  await profile(t)
  const d = p.getByRole('dialog')
  await click(d.getByText('Preferences', { exact: true }).first(), 900)
  await click(d.getByText('Dark', { exact: true }), 1400)
  await closeDialog(t)
  await wait(2000)
  hush()
})

const wanted = process.argv[2]
const found = chapters.find(c => c.id === wanted)
if (!found) {
  console.log(chapters.map(c => c.id).join(' '))
  process.exit(0)
}
const t = await open(found.id)
try {
  await t.start(found.path)
  await found.run(t)
  await t.finish({ id: found.id, number: chapters.indexOf(found) + 1, ...found.meta })
  console.log('ok', found.id)
} catch (e) {
  console.log('FAIL', found.id, e.message.split('\n').slice(0, 6).join(' | '), e.stack.match(/story\.mjs:\d+/)?.[0])
  await t.p.screenshot({ path: `fail-${found.id}.png` }).catch(() => {})
  await t.browser.close()
  process.exit(1)
}
