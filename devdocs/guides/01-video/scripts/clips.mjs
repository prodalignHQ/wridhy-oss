import { open } from './lib.mjs'
import { mockBlinkit } from './blinkit-mock.mjs'
const name = process.argv[2]
const clips = {}
const clip = (id, path, fn, pre) => clips[id] = { path, fn, pre }
const pop = p => p.locator('[data-slot=popover-content]').last()
const row = (p, i) => p.locator('tbody tr').nth(i)

async function importStatement(t, { narrate }) {
  const { p, click, btn, wait, say, hover } = t
  await click(btn('Upload Statement'))
  if (narrate) await say('Pick the account the statement belongs to', 300)
  await click(p.locator('#account-select-trigger'))
  await click(p.getByRole('option', { name: /HDFC Salary/ }))
  if (narrate) await say('Drop in a CSV, Excel or PDF file', 300)
  await hover(p.getByText('Drop your bank statement here')); await wait(700)
  await p.locator('input[type=file]').setInputFiles('HDFC_Statement_Dec2026.xlsx'); await wait(1200)
}

clip('dashboard', '/dashboard', async t => {
  const { p, say, hover, wait, scroll, click, btn } = t
  await say('Dashboard: the month at a glance', 1400)
  for (const [label, text] of [['Spent in December', 'What went out, compared with last month'], ['Household Net Worth', 'Net worth, with the change since the last snapshot']]) {
    await hover(p.getByText(label).first()); await say(text, 1900)
  }
  await say('Where it went, and what changed most', 300); await scroll(420, 1400); await wait(2000); await scroll(-420, 1100)
  await say('See the household, yourself or your partner', 300)
  await click(btn('Mine', true), 1600); await click(btn('Rori', true), 1600); await click(btn('Household', true), 1200)
  await say('Switch to any earlier month', 300)
  const previous = btn('Previous month')
  await click(previous, 1800)
  for (let i = 0; i < 3; i++) await click(previous, 500)
  await wait(1800)
})

clip('accounts', '/dashboard', async t => {
  const { p, say, click, wait, btn, type, hover } = t
  await say('Banks and cards live under your profile', 1000)
  await click(p.getByText('demo@wridhy.io').first(), 1000)
  await click(p.getByRole('dialog').getByRole('button', { name: 'Banks & Cards' }), 1200)
  await say('Accounts are grouped by who holds them', 2200)
  await say('Add a new account', 200)
  await click(btn('Add Account'), 900)
  const d = p.getByRole('dialog').last()
  await click(d.getByText('Savings Account', { exact: true }).first(), 900)
  await say('Choose the bank', 200)
  await click(d.getByText(/HDFC/).first(), 900)
  await say('Only the first and last four digits are needed', 200)
  await type(d.getByPlaceholder('0042'), '5010')
  await type(d.getByPlaceholder('9184'), '7731')
  await type(d.locator('#savings-nickname'), 'HDFC Emergency Fund')
  await say('Choose who holds it, or mark it joint', 300)
  await click(d.getByRole('radio', { name: 'Joint' }), 1500)
  await click(d.getByRole('button', { name: /Review|Next|Continue/ }).last(), 1500)
  await click(d.getByRole('button', { name: 'Done', exact: true }), 2200)
  const done = p.getByRole('button', { name: /^(Done|Finish|Go to)/ })
  if (await done.count()) await click(done.last(), 1500)
  await say('The new account is ready for statements', 2000)
  await say('Rename it or save its statement password any time', 300)
  await click(btn('Edit HDFC Emergency Fund'), 2400)
  await t.esc()
})

clip('profile', '/dashboard', async t => {
  const { p, say, click, btn, wait, type, hover } = t
  await say('Your profile opens from the sidebar', 1000)
  await click(p.getByText('demo@wridhy.io').first(), 1200)
  await say('Change your name, email or avatar', 1200)
  await type(p.locator('#profile-name'), 'Pran Sharma')
  await click(btn('Save Changes'), 2200)
  await say('Deleting your account is here too', 600)
  await click(btn('Delete Account', true), 1200)
  await say('It only goes ahead once you type your email', 2600)
  await click(btn('Cancel', true), 1200)
})

clip('household-linking', '/dashboard', async t => {
  const { p, say, click, btn, wait, type, hover } = t
  const profile = email => click(p.getByText(email).first(), 1200)
  const tab = name => click(p.getByRole('dialog').getByRole('button', { name }), 1200)
  const close = () => click(p.getByRole('dialog').getByRole('button', { name: /Close/ }).last(), 900)
  const signIn = async email => {
    await type(p.locator('input[type=email]'), email)
    await type(p.locator('input[type=password]'), 'password123')
    await click(p.locator('button[type=submit]'), 2400)
    await p.waitForLoadState('networkidle')
  }
  const signOut = async () => { await click(btn('Logout'), 1200); await p.waitForURL('**/login**') }

  await say('Give your partner their own login', 1000)
  await profile('demo@wridhy.io'); await tab('Household')
  await click(btn('Link Profile'), 1200)
  await say('Create a link and send it to them', 2400)
  const link = await p.getByRole('dialog').last().locator('input[readonly]').inputValue()
  await click(btn('Done', true), 900); await close()
  await signOut()
  await say('Rori opens the link and signs in', 600)
  await p.goto(link); await p.waitForLoadState('networkidle'); await wait(900)
  await say('Rori opens the link and signs in', 600)
  await signIn('rori@wridhy.io')
  await say('Joining shares the whole household with both of you', 2600)
  await say('Sharing Gmail statement sync is their choice', 2000)
  await click(btn('Accept & Link Profile'), 2600)
  await close()
  await say('Rori now sees the same accounts and spending', 2800)
  await signOut()
  await say('Back in your account...', 600)
  await signIn('demo@wridhy.io')
  await profile('demo@wridhy.io'); await tab('Household')
  await say('...Rori is a member, and you both see the same household', 3000)
})

clip('statement-import', '/statements', async t => {
  const { p, say, click, btn, wait, hover, scroll } = t
  await say('Statement history, grouped by month', 1600)
  await importStatement(t, { narrate: true })
  await say('Preview every row before anything is saved', 2600)
  await click(btn(/Confirm Import/), 2400)
  await say('Imported and listed under its month', 1800)
  await say('Open a statement to see what it added', 200)
  await click(btn('9 imported'), 2600); await click(btn('9 imported'), 900)
  await say('Filed under the wrong month? Change it on the row', 600)
  const tagged = p.getByLabel('Change tagged month for HDFC Salary & Savings').first()
  await hover(tagged)
  // Click the month part of the field (not the picker icon), then step it down
  const box = await tagged.boundingBox()
  await t.moveTo(box.x + 28, box.y + box.height / 2, 300)
  await p.mouse.down(); await wait(60); await p.mouse.up(); await wait(1300)
  await p.keyboard.press('ArrowDown'); await wait(1600)
  await say('The statement moves to that month', 300)
  await hover(p.getByText('HDFC_Statement_Dec2026.xlsx').first()); await wait(2200)
  await scroll(-1500, 1200)
  await say('Import the same file again...', 300)
  await importStatement(t, { narrate: false })
  await click(btn(/Confirm Import/), 2600)
  await say('...and duplicates are skipped', 1500)
  const skipped = p.getByRole('button', { name: /9 skipped/ }).first()
  if (await skipped.count()) await click(skipped, 2600)
})

clip('transactions', '/transactions', async t => {
  const { p, say, click, btn, wait, type, esc, hover } = t
  await say('Every transaction across every account', 1600)
  const search = p.getByPlaceholder('Filter by description...')
  await say('Search by description', 200); await type(search, 'swiggy'); await wait(1400)
  await search.fill(''); await wait(900)
  await say('Filter by month or date range', 200)
  await click(btn('All Dates'), 900); await click(pop(p).getByRole('button', { name: 'Nov' }), 1800)
  await click(btn(/November/), 700); await click(pop(p).getByRole('button', { name: 'All Dates' }), 900)
  await say('Narrow down to debits or credits', 200)
  await click(btn('More'), 800); await click(p.getByText('Credit', { exact: true }).last(), 1600); await wait(300); await click(pop(p).getByRole('button', { name: 'All', exact: true }), 600); await esc()
  await say('Change a category right in the row', 200)
  const spotify = p.locator('tbody tr').filter({ hasText: 'SPOTIFY' }).first()
  await click(spotify.locator('td').nth(3).locator('button').first(), 1000)
  await click(pop(p).getByText('Entertainment', { exact: true }), 900)
  await say('Turn that change into a rule from the notification', 900)
  await click(btn('Create rule'), 1200)
  await say('The match and category are already filled in', 2400)
  await click(p.getByRole('dialog').getByRole('button', { name: 'Create Rule' }), 2200)
  await say('Mark an unusual expense as one-time', 200)
  await click(row(p, 0).locator('td').nth(4).locator('button').first(), 1800)
  await say('Select several rows to edit them together', 200)
  for (const i of [2, 3, 4]) await click(row(p, i).locator('input[type=checkbox], [role=checkbox]').first(), 300)
  await wait(700)
  await click(row(p, 2).locator('td').nth(3).locator('button').first(), 900)
  await click(pop(p).getByText('Utilities', { exact: true }), 1200)
  await click(p.getByRole('dialog').getByRole('button', { name: /^(Yes|Apply to)/ }).last(), 2000)
  await say('Export what you see as CSV', 200)
  await click(btn('Export CSV'), 1800)
})

clip('splitting', '/dashboard', async t => {
  const { p, say, click, btn, wait, type, nav, hover } = t
  await say('Add the people you share money with', 1000)
  await click(p.getByText('demo@wridhy.io').first(), 1000)
  const d = p.getByRole('dialog')
  await click(d.getByText('Household', { exact: true }).first(), 1500)
  await click(d.getByRole('button', { name: /Add Person/ }).first(), 1000)
  const form = p.getByRole('dialog').last()
  await type(form.locator('input').first(), 'Parents')
  await click(form.getByRole('button', { name: /Save|Add|Create/ }).last(), 1800)
  await click(p.getByRole('dialog').getByRole('button', { name: /Close/ }).last(), 900)
  await nav('/transactions')
  await say('Assign any expense to one person or several', 500)
  const owner = row(p, 0).locator('td').nth(6).locator('button').first()
  await click(owner, 1000)
  await click(pop(p).getByText('Parents', { exact: true }), 900)
  await say('The amount is split between everyone selected', 1500)
  await click(btn('Apply', true), 1800)
  await click(row(p, 1).locator('td').nth(6).locator('button').first(), 900)
  await click(pop(p).getByText('Rori', { exact: true }), 900)
  await click(btn('Apply', true), 1800)
  await say('Filter the list by person', 300)
  await click(btn('More'), 800); await click(p.getByText('Parents', { exact: true }).last(), 2200); await t.esc()
})

clip('rules', '/rules', async t => {
  const { p, say, click, btn, wait, type, esc, scroll } = t
  await say('Rules assign categories automatically', 1800)
  await click(btn('New Rule'), 900)
  const d = p.getByRole('dialog')
  await say('Match on the description or the amount', 300)
  await type(d.locator('input').first(), 'SWIGGY'); await wait(600)
  await say('Preview the matching transactions before saving', 2000)
  await click(d.getByText('Entertainment').first(), 700)
  await click(pop(p).getByText('Food & Dining', { exact: true }), 900)
  await click(d.getByRole('button', { name: 'Create Rule' }), 1800)
  await say('Run the rules over existing transactions', 300)
  await click(btn('Re-apply Rules'), 2200)
  const confirm = p.getByRole('dialog').getByRole('button', { name: /Re-?apply|Confirm|Yes/ })
  if (await confirm.count()) await click(confirm.last(), 2000)
  await say('Default rules cover common merchants, and you can edit them', 300)
  await click(p.getByText(/Default Rules/).first(), 1000); await scroll(600, 2200); await wait(600); await scroll(-600, 1200)
  await say('Create your own categories', 300)
  await click(btn('New Category'), 900)
  await type(p.getByRole('dialog').locator('input').first(), 'Pet Care')
  await say('Each one counts as expense, investment, income or transfer', 1800)
  await click(p.getByRole('dialog').getByRole('button', { name: 'Create Category' }), 2000)
})

clip('invoices', '/statements', async t => {
  const { p, say, click, btn, wait, scroll, nav, esc, hover } = t
  await nav('/invoices')
  await say('Invoices pool a month of statements for settling up', 1800)
  await click(btn('Create Draft'), 900)
  await say('Choose the month and the statements to include', 2200)
  await click(p.getByRole('button', { name: 'Create Draft' }).last(), 2000)
  await say('Unassigned expenses are flagged', 300)
  await click(btn(/^Unassigned \(/), 1200)
  await say('Tag anything paid for someone else', 300)
  for (let i = 0; i < 2; i++) {
    await click(row(p, 0).locator('td').nth(4).locator('button').first(), 900)
    await click(pop(p).getByText('Rori', { exact: true }), 500)
    await click(btn('Apply', true), 1400)
  }
  await say('Assign the rest to whoever holds each account', 300)
  await click(btn('Assign rest to account holders'), 1800)
  await click(btn('Assign', true), 2200)
  await click(btn(/^All \(/), 1200)
  await say('Generate the invoice when it looks right', 300)
  await click(btn(/Generate Invoice/), 2000)
  await say("The analysis shows each person's share", 200)
  await click(p.getByText('Analysis', { exact: true }).first(), 1800)
  await scroll(900, 4500); await wait(900); await scroll(-900, 1200)
  await say('Settle Up shows who pays whom', 300)
  const settle = p.getByRole('heading', { name: 'Settle Up' })
  await hover(settle); await scroll(380, 1200); await wait(2200)
  await say('Open an amount to see the transactions behind it', 300)
  await click(p.locator('details summary').first(), 2800)
  await scroll(-1500, 1200)
  await say('Export it to share', 300)
  await click(btn(/Export/), 2200); await esc()
}, async t => { await importStatement(t, { narrate: false }); await t.click(t.btn(/Confirm Import/), 2500) })

clip('insights', '/insights', async t => {
  const { p, say, click, btn, wait, scroll, hover, moveTo } = t
  await say('Income, spending, investments and net flow', 2000)
  await say('Group by billing period or by transaction date', 300)
  await click(btn('Transaction Date'), 2000); await click(btn(/Billing Period/), 1600)
  await say('See one person at a time', 300)
  await click(btn('Pran', true), 1800); await click(btn('Pran', true), 600); await click(btn('Rori', true), 1800); await click(btn('Rori', true), 600)
  await say('Income against spending, month by month', 300)
  await scroll(280, 1000)
  for (const x of [360, 620, 880, 1140, 1330]) { await moveTo(x, 520, 500); await wait(450) }
  await say('Each category compared with last month', 300); await scroll(520, 1800); await wait(2200)
  await say('...and with its 12-month average', 300); await hover(p.getByText('Average Spending (12 mo.)')); await wait(2000)
  await scroll(-800, 1200)
  await say('Look back at any month', 300)
  const previous = btn('Previous month')
  for (let i = 0; i < 5; i++) await click(previous, 500)
  await wait(2000)
})

clip('net-worth', '/networth', async t => {
  const { p, say, click, btn, wait, scroll, hover, type } = t
  await say('Household assets, liabilities and net worth', 2000)
  await say('Plus how much of it is easy to liquidate', 2200)
  await say('Split into equity, debt and cash', 300); await scroll(230, 900); await wait(1600); await scroll(-230, 700)
  await say('Switch to one person to edit their holdings', 300)
  await click(btn(/Pran\s*\(Self\)/), 1800)
  await say('Update values in place', 300)
  await click(btn('Edit Values'), 1000); await scroll(400, 1200)
  const inputs = p.locator('input:visible')
  const n = await inputs.count()
  for (let i = 0; i < n; i++) if (/^720000(\.0+)?$/.test((await inputs.nth(i).inputValue()).replace(/,/g, ''))) { await type(inputs.nth(i), '755000'); await p.keyboard.press('Tab'); console.log('edited'); break }
  await wait(900); await scroll(-400, 1000)
  await click(btn('Finish Editing'), 1500)
  await say('Save a snapshot to record the month', 300)
  await click(btn('Save Snapshot'), 1800)
  const ok = p.getByRole('dialog').getByRole('button', { name: /Save|Confirm|Overwrite|Yes/ })
  if (await ok.count()) await click(ok.last(), 1800)
  await click(btn(/All Household/), 1500)
  await say('History over twelve months', 300); await scroll(1900, 4000); await wait(1200)
  await say('Compare any two snapshots', 200)
  await click(btn('Compare', true), 900)
  const d = p.getByRole('dialog')
  await click(d.getByText('01 Dec 2026'), 300); await click(d.getByText('01 Aug 2026'), 600)
  await click(d.getByRole('button', { name: /Next/ }), 1600)
  await wait(900); await scroll(500, 2000); await wait(1200)
})

clip('income-growth', '/income-growth', async t => {
  const { p, say, click, btn, wait, scroll, type } = t
  await click(btn('Pran', true), 600)
  await say('Income and tax paid, by financial year', 2400)
  await say('Or see where it came from', 300)
  await click(btn(/Source Breakdown/), 2400); await click(btn(/Gross vs Net/), 1000)
  await say('Every year on record, with its notes', 300); await scroll(450, 1500); await wait(2000); await scroll(-450, 1000)
  await say('Add a financial year', 300)
  await click(btn('Add Financial Year'), 900)
  await say('Figures can be calculated from salary history', 300)
  await click(p.getByRole('dialog').getByRole('button', { name: /Calculate from Salary/ }), 2500)
  await click(p.getByRole('dialog').getByRole('button', { name: 'Record FY Income' }), 2500)
})

clip('salary-progress', '/salary-progress', async t => {
  const { p, say, click, btn, wait, scroll, type } = t
  await click(btn('Pran', true), 600)
  await say('Every employer and every revision', 1500); await scroll(500, 2200); await wait(1200); await scroll(-500, 1200)
  await say('Record a hike, even mid-year', 300)
  await click(btn('Record Hike'), 1000)
  const d = p.getByRole('dialog')
  await type(d.getByPlaceholder('e.g. 2400000'), '990000'); await wait(500)
  await say('The hike percentage is worked out for you', 1800)
  await type(d.getByPlaceholder('e.g. 150000'), '73000')
  await click(d.getByRole('button', { name: 'Record Hike' }), 2400)
  await say('Compensation over your whole career', 200)
  await click(p.getByText('Career Timeline & Chart'), 2600); await scroll(450, 1800); await wait(1200); await scroll(-450, 1000)
  await say('Work out what you actually earned in a financial year', 200)
  await click(p.getByText('Mid-Year Proration Calculator'), 900)
  await click(btn('Calculate', true), 1800); await scroll(400, 1800); await wait(1800)
})

clip('privacy-and-themes', '/dashboard', async t => {
  const { p, say, click, btn, wait, nav, scroll } = t
  await say('Privacy mode hides every number', 1200)
  await click(btn('Toggle privacy mode'), 2200)
  await say('It stays on as you move around', 200)
  await nav('/transactions'); await wait(1600); await nav('/networth'); await wait(1800)
  await say('Turn it off, or press Alt+P', 300)
  await click(btn('Toggle privacy mode'), 1800)
  await say('Light, dark, or match the system', 500)
  await click(p.getByText('demo@wridhy.io').first(), 900)
  const d = p.getByRole('dialog')
  await click(d.getByText('Preferences', { exact: true }).first(), 1200)
  await click(d.getByText('Dark', { exact: true }), 1800)
  await click(d.getByRole('button', { name: /Close/ }).last(), 1200)
  await nav('/dashboard'); await wait(1500); await nav('/insights'); await wait(2200)
})

clip('gmail-sync', '/statements', async t => {
  const { p, say, click, btn, wait, hover, type, nav, scroll } = t
  // Stand-in for Google's consent screen: the real one is never contacted
  await p.route('https://accounts.google.com/**', route => {
    const q = new URL(route.request().url()).searchParams
    const back = `${q.get('redirect_uri')}?code=demo-code&state=${encodeURIComponent(q.get('state'))}`
    route.fulfill({ contentType: 'text/html; charset=utf-8', body: `<!doctype html><body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#eef0f4;font-family:system-ui">
      <div style="background:#fff;border:2px dashed #9aa3b5;border-radius:18px;padding:44px 52px;width:520px">
      <div style="font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#8a6100;background:#fff3cd;display:inline-block;padding:5px 10px;border-radius:6px">Demo stand-in</div>
      <h2 style="margin:18px 0 6px">Google's consent screen appears here</h2>
      <p style="color:#555;line-height:1.6">Wridhy asks for two permissions:<br>• Read-only access to Gmail<br>• Your email address</p>
      <a href="${back}" style="display:inline-block;margin-top:14px;background:#0b1533;color:#fff;text-decoration:none;padding:13px 34px;border-radius:10px;font-weight:600">Allow</a></div></body>` })
  })
  await say('Fetch statements straight from your inbox', 1800)
  await click(btn('Connect Gmail'), 1200)
  await say('You approve read-only access with Google', 2200)
  await click(p.getByRole('link', { name: 'Allow' }), 2500)
  await p.waitForLoadState('networkidle')
  await say('Connected. Manage or disconnect it any time', 2600)
  await click(p.getByRole('dialog').getByRole('button', { name: /Close/ }).last(), 900)
  await nav('/statements')
  await say('Scan a month of email for statement PDFs', 1200)
  await click(btn(/Scan Gmail/), 2600)
  const d = p.getByRole('dialog')
  await say('Each PDF is matched to one of your accounts', 2600)
  await click(d.getByRole('button', { name: /Import Selected/ }), 2600)
  await say('Locked PDFs ask for their password', 1400)
  await type(d.getByPlaceholder('PDF password'), 'demo1234')
  await say('It can be saved, encrypted, for next time', 1600)
  await click(d.getByRole('button', { name: /Import Selected/ }), 3200)
  await click(d.getByRole('button', { name: 'Close' }).first(), 1200)
  await say('Imported and marked as coming from Gmail', 2600)
  await nav('/dashboard'); await nav('/statements')
  const month = p.getByLabel('Select month to scan Gmail')
  await hover(month); await month.fill('2026-11'); await wait(900)
  await click(btn(/Scan Gmail/), 2600)
  await say('Next time the saved password is used', 1800)
  await click(d.getByRole('button', { name: /Import Selected/ }), 3200)
  await click(d.getByRole('button', { name: 'Close' }).first(), 1200)
  await say('Imported transactions arrive categorized', 600)
  await click(btn('7 imported'), 3200)
})

clip('multi-gmail', '/dashboard', async t => {
  const { p, say, click, btn, wait, nav } = t
  let authStep = 0
  await p.route('https://accounts.google.com/**', route => {
    authStep += 1
    const q = new URL(route.request().url()).searchParams
    const code = authStep >= 2 ? 'demo-code-2' : 'demo-code'
    const accountLabel = authStep >= 2 ? 'rori@wridhy.io' : 'demo@wridhy.io'
    const back = `${q.get('redirect_uri')}?code=${code}&state=${encodeURIComponent(q.get('state'))}`
    route.fulfill({ contentType: 'text/html; charset=utf-8', body: `<!doctype html><body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#eef0f4;font-family:system-ui">
      <div style="background:#fff;border:2px dashed #9aa3b5;border-radius:18px;padding:44px 52px;width:520px">
      <div style="font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#8a6100;background:#fff3cd;display:inline-block;padding:5px 10px;border-radius:6px">Demo stand-in</div>
      <h2 style="margin:18px 0 6px">Google's consent screen appears here</h2>
      <p style="color:#555;line-height:1.6">Signing in as <strong>${accountLabel}</strong><br>• Read-only access to Gmail<br>• Your email address</p>
      <a href="${back}" style="display:inline-block;margin-top:14px;background:#0b1533;color:#fff;text-decoration:none;padding:13px 34px;border-radius:10px;font-weight:600">Allow</a></div></body>` })
  })

  await say('Link multiple Gmail accounts in Connectors', 1000)
  await click(p.getByText('demo@wridhy.io').first(), 1000)
  await click(p.getByRole('dialog').getByRole('button', { name: 'Connectors' }), 1200)
  await click(btn('Connect Gmail').first(), 1000)
  await say('Connect your primary Gmail inbox', 1600)
  await click(p.getByRole('link', { name: 'Allow' }), 2200)
  await p.waitForLoadState('networkidle')
  await say('Add a second inbox for a family member directly', 1600)
  await click(btn('Connect Gmail').last(), 1000)
  await click(p.getByRole('link', { name: 'Allow' }), 2400)
  await p.waitForLoadState('networkidle')
  await say('Both accounts appear in Connectors and can be paused or assigned', 2800)
  await click(p.getByRole('dialog').getByRole('button', { name: 'Household', exact: true }), 1200)
  await say('Family profiles show their assigned Gmail inbox', 2200)
  await click(p.getByRole('dialog').getByRole('button', { name: /Close/ }).last(), 900)
  await nav('/statements')
  await say('Statements scans all active personal and family inboxes', 2000)
  await click(btn(/Scan Gmail/), 2800)
  await wait(1200)
})

clip('order-details', '/dashboard', async t => {
  const { p, say, click, btn, wait, nav, esc } = t
  await p.route('https://accounts.google.com/**', route => {
    const q = new URL(route.request().url()).searchParams
    const back = `${q.get('redirect_uri')}?code=demo-code&state=${encodeURIComponent(q.get('state'))}`
    route.fulfill({ contentType: 'text/html; charset=utf-8', body: `<!doctype html><body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#eef0f4;font-family:system-ui">
      <div style="background:#fff;border:2px dashed #9aa3b5;border-radius:18px;padding:44px 52px;width:520px">
      <div style="font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#8a6100;background:#fff3cd;display:inline-block;padding:5px 10px;border-radius:6px">Demo stand-in</div>
      <h2 style="margin:18px 0 6px">Google's consent screen appears here</h2>
      <p style="color:#555;line-height:1.6">Wridhy asks for two permissions:<br>• Read-only access to Gmail<br>• Your email address</p>
      <a href="${back}" style="display:inline-block;margin-top:14px;background:#0b1533;color:#fff;text-decoration:none;padding:13px 34px;border-radius:10px;font-weight:600">Allow</a></div></body>` })
  })

  await say('Opt in to fetch restaurant and item details from order emails', 1400)
  await click(p.getByText('demo@wridhy.io').first(), 1000)
  const d = p.getByRole('dialog')
  await click(d.getByRole('button', { name: 'Connectors' }), 1000)
  await click(btn('Connect Gmail').first(), 900)
  await click(p.getByRole('link', { name: 'Allow' }), 2200)
  await p.waitForLoadState('networkidle')
  await click(d.getByRole('button', { name: 'Food Delivery Orders' }), 1200)
  await say('Turn on Swiggy and Zomato under Connectors', 400)
  const switches = d.getByRole('switch')
  await click(switches.nth(0), 900)
  await click(switches.nth(1), 1400)
  await say('Backfill past orders for any date range', 600)
  await click(d.getByRole('button', { name: /Backfill past transactions/ }), 1000)
  await click(d.getByRole('button', { name: 'Run backfill' }), 2600)
  await say('Matched orders are attached to your transactions', 1800)
  await click(d.getByRole('button', { name: /Close/ }).last(), 1000)

  await nav('/transactions')
  await say('Open the info icon to see the restaurant, items and bill', 600)
  const search = p.getByPlaceholder('Filter by description...')
  await t.type(search, 'swiggy'); await wait(900)
  await click(btn('Order details from Swiggy').first(), 3200)
  await esc()
  await search.fill(''); await wait(600)
  await t.type(search, 'zomato'); await wait(900)
  await click(btn('Order details from Zomato').first(), 2800)
  await esc()
})

clip('blinkit-sync', '/dashboard', async t => {
  const { ctx, say, click, btn, wait, nav, esc, type, hover } = t
  const main = t.p
  await mockBlinkit(ctx)
  // The page's own login state, on the stand-in site only
  await ctx.addInitScript(() => {
    if (location.origin === 'https://blinkit.com') window.__reduxStore__ = { getState: () => ({ data: { auth: { accessToken: 'demo-token' }, location: { coords: { lat: 12.97, lon: 77.59 } } } }) }
  })

  await say('Some vendors are read through your own browser', 1400)
  await click(main.getByText('demo@wridhy.io').first(), 1000)
  const d = main.getByRole('dialog')
  await click(d.getByRole('button', { name: 'Connectors' }), 1000)
  await click(d.getByRole('button', { name: /Grocery/ }), 1200)
  await click(d.getByRole('switch').first(), 1400)
  await say('Drag the Sync Blinkit bookmark to your bookmarks bar', 400)
  const link = d.locator('a[title^="Drag me"]')
  await hover(link, 700); await wait(1800)
  const href = await link.getAttribute('href')
  await click(d.getByRole('button', { name: /Close/ }).last(), 800)

  // The shopper's own tab, on the (stand-in) Blinkit site
  const site = await ctx.newPage()
  await site.goto('https://blinkit.com/account/orders')
  await site.evaluate(h => { document.getElementById('sync-bookmark').href = h }, href)
  await t.switchTo(site)
  await say('Open Blinkit and log in as usual', 1600)
  await say('Click the bookmark while you are on the site', 400)
  const popup = ctx.waitForEvent('page')
  await click(site.locator('#sync-bookmark'), 1500)
  const win = await popup
  await win.waitForLoadState('networkidle')
  await win.addStyleTag({ content: 'body{zoom:1.6;background:#fff}' })
  await t.switchTo(win)
  await say('A small Wridhy window opens: pick the dates to read', 1800)
  await click(win.getByRole('button', { name: /Read my Blinkit orders/ }), 600)
  await say('Your own browser reads the orders, using your login', 1500)
  await win.getByText('Done').waitFor({ timeout: 30000 })
  await say('Orders are matched to your transactions. Nothing but order details leaves your browser', 3200)
  // Closing the window ends its page, so the usual click-then-wait would wait on a page that is gone
  await hover(win.getByRole('button', { name: 'Close' }), 600); await wait(150)
  await win.mouse.down().catch(() => {}); await win.mouse.up().catch(() => {})
  await win.waitForEvent('close').catch(() => {})

  await t.switchTo(main)
  await nav('/transactions')
  await say('Items and bill now show on your Blinkit transactions', 800)
  const search = main.getByPlaceholder('Filter by description...')
  await type(search, 'blinkit'); await wait(900)
  await click(btn('Order details from Blinkit').first(), 3400)
  await esc()
})

const standIn = (title, body) => `<!doctype html><body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#eef0f4;font-family:system-ui">
  <div style="background:#fff;border:2px dashed #9aa3b5;border-radius:18px;padding:44px 52px;width:560px">
  <div style="font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#8a6100;background:#fff3cd;display:inline-block;padding:5px 10px;border-radius:6px">Demo stand-in</div>
  <h2 style="margin:18px 0 6px">${title}</h2>${body}</div></body>`

clip('holdings-sync', '/networth', async t => {
  const { p, ctx, say, click, btn, wait, type, scroll, switchTo, nav } = t
  await p.route('https://accounts.google.com/**', route => {
    const q = new URL(route.request().url()).searchParams
    const back = `${q.get('redirect_uri')}?code=demo-code&state=${encodeURIComponent(q.get('state'))}`
    route.fulfill({ contentType: 'text/html; charset=utf-8', body: standIn("Google's consent screen appears here", `<p style="color:#555;line-height:1.6">Wridhy asks for two permissions:<br>• Read-only access to Gmail<br>• Your email address</p>
      <a href="${back}" style="display:inline-block;margin-top:14px;background:#0b1533;color:#fff;text-decoration:none;padding:13px 34px;border-radius:10px;font-weight:600">Allow</a>`) })
  })
  // Zerodha's developer console and login are stood in for: the real ones are never contacted
  await ctx.route('https://developers.kite.trade/**', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: standIn("Zerodha's developer console appears here", `<p style="color:#555;line-height:1.6">Your Kite Connect app, once created with the redirect URL from Wridhy:</p>
    <table style="width:100%;font-size:15px;line-height:2.2"><tr><td style="color:#666">API key</td><td><code>demoKiteKey123</code></td></tr><tr><td style="color:#666">API secret</td><td><code>demoKiteSecret456</code></td></tr></table>`) }))
  await ctx.route('https://kite.zerodha.com/**', route => {
    const back = 'http://localhost:3000/holdings/callback?action=login&type=login&status=success&request_token=demoRequestToken789'
    route.fulfill({ contentType: 'text/html; charset=utf-8', body: standIn("Zerodha's login page appears here", `<p style="color:#555;line-height:1.6">You sign in on Zerodha, and it sends you back to Wridhy. Wridhy never sees your password.</p>
      <a href="${back}" style="display:inline-block;margin-top:14px;background:#0b1533;color:#fff;text-decoration:none;padding:13px 34px;border-radius:10px;font-weight:600">Log in</a>`) })
  })
  const dlg = () => p.getByRole('dialog').last()
  const rowOfMe = () => p.getByRole('dialog').first().getByText(/\(you\)/).first().locator('xpath=ancestor::div[contains(@class,"justify-between")][1]')

  await say('Keep Net Worth up to date without typing it in', 1800)
  await click(p.getByText('demo@wridhy.io').first(), 1000)
  await click(p.getByRole('dialog').getByRole('button', { name: 'Connectors' }), 1000)
  await say('Statements are read from your own Gmail', 400)
  await click(btn('Connect Gmail').first(), 900)
  await click(p.getByRole('link', { name: 'Allow' }), 2200)
  await p.waitForLoadState('networkidle')
  await click(p.getByRole('dialog').getByRole('button', { name: 'Investments' }), 1200)

  await say('Turn on the CDSL statement for mutual funds', 400)
  await click(p.getByRole('switch', { name: /CDSL/ }), 1400)
  await click(rowOfMe().getByRole('button', { name: 'Set up' }), 1200)
  await click(dlg().getByRole('button', { name: 'Get started' }), 900)
  await click(dlg().getByRole('button', { name: 'Continue' }), 900)
  await say('Your PAN opens the locked statement. It is stored encrypted', 400)
  await type(dlg().getByLabel(/^PAN for/), 'ABCDE1234F')
  await click(dlg().getByRole('button', { name: 'Continue' }), 900)
  await say('You agree to exactly what is read, and can withdraw it any time', 400)
  await click(dlg().getByRole('checkbox').first(), 1800)
  await click(dlg().getByRole('button', { name: /Allow and sync/ }), 3200)
  await say('Funds are matched to your existing ones and updated', 3000)
  await click(dlg().getByRole('button', { name: 'Done' }), 1000)

  await say('Brokers work too. Zerodha reads your stocks with your own Kite app', 400)
  await click(p.getByRole('switch', { name: /Zerodha/ }), 1400)
  await click(p.getByRole('dialog').first().getByText(/\(you\)/).last().locator('xpath=ancestor::div[contains(@class,"justify-between")][1]').getByRole('button', { name: 'Set up' }), 1200)
  await click(dlg().getByRole('button', { name: 'Get started' }), 900)
  await say('Create the Kite app on Zerodha with the redirect URL shown here', 1800)
  const popup = ctx.waitForEvent('page')
  await click(dlg().locator('a[href^="https://developers.kite.trade"]'), 1200)
  const consolePage = await popup
  await consolePage.waitForLoadState('networkidle')
  await switchTo(consolePage)
  await say('It gives you an API key and secret', 2600)
  await consolePage.close()
  await switchTo(p)
  await click(dlg().getByRole('button', { name: 'Continue' }), 900)
  await say('Paste them here. The secret is stored encrypted', 300)
  await type(dlg().getByLabel(/^API key for/), 'demoKiteKey123')
  await type(dlg().getByLabel(/^API secret for/), 'demoKiteSecret456')
  await click(dlg().getByRole('button', { name: 'Continue' }), 900)
  await say('Zerodha is only ever read from. It never places orders', 300)
  await click(dlg().getByRole('checkbox').first(), 1600)
  await click(dlg().getByRole('button', { name: /Allow and continue/ }), 1400)
  await say('Zerodha keeps a login for a day, so you sign in on Zerodha', 600)
  await click(dlg().getByRole('button', { name: 'Log in to Zerodha' }), 1800)
  await say('You are sent back, and your stocks are read', 400)
  await click(p.getByRole('link', { name: 'Log in' }), 2000)
  await p.waitForLoadState('networkidle')
  await dlg().getByText(/added|updated/i).first().waitFor({ timeout: 20000 })
  await wait(2600)
  await click(dlg().getByRole('button', { name: 'Done' }), 2000)

  await nav('/networth')
  await say('Funds and stocks are now in Net Worth. From now on, one click on Sync now', 600)
  await scroll(900, 2200); await wait(2400)
  await scroll(600, 1800); await wait(2000)
})

const c = clips[name]
if (!c) { console.log(Object.keys(clips).join(' ')); process.exit(0) }
const t = await open(c.path)
try {
  if (c.pre) { await t.go(c.path); await c.pre(t) }
  await t.start(name); await c.fn(t); await t.finish(name)
} catch (e) {
  console.log('FAIL', name, e.message.split('\n').slice(0, 5).join(' | '), e.stack.match(/clips\.mjs:\d+/)?.[0])
  await t.p.screenshot({ path: `fail-${name}.png` }).catch(() => {})
  await t.b.close(); process.exit(1)
}
