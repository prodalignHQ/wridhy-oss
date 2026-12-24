// capture.mjs <page>: sign in on the fresh database and take that page's screenshots
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { chromium } from 'playwright'
import XLSX from 'xlsx'
import { fileName, statementRows } from './fixtures.mjs'

const USER = { name: 'Pran', email: 'demo@wridhy.io', password: 'password123' }

const id = process.argv[2]
const { default: page } = await import(`./pages/${id}.mjs`)
// The standalone app serves everything from one port, and starts with no account
const standalone = page.app === 'standalone'
const BASE = `http://localhost:${standalone ? process.env.STANDALONE_PORT || 3000 : 3000}`
const API = standalone ? BASE : 'http://localhost:3001'
const out = `${process.env.REPO}/docs/manual/images/${id}`

/** A brand-new account ('fresh') or a year of sample data ('demo') */
async function seed() {
  if (page.seed === 'demo') {
    execFileSync('pnpm', ['run', 'db:seed-demo'], { cwd: process.env.REPO, stdio: 'ignore' })
    return
  }
  const res = await fetch(`${API}/api/auth/sign-up/email`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: BASE },
    body: JSON.stringify(USER),
  })
  if (!res.ok) throw new Error(`Sign-up failed: ${res.status} ${await res.text()}`)
  execFileSync('docker', ['exec', process.env.PG, 'sh', '-c',
    'psql -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d wridhy_docs -c "UPDATE users SET email_verified = true"'])
}

if (!standalone) await seed()
const browser = await chromium.launch()
const context = await browser.newContext({
  viewport: page.viewport ?? { width: 1280, height: 960 },
  deviceScaleFactor: 2,
  colorScheme: 'light',
  reducedMotion: 'reduce',
})
const p = await context.newPage()
p.setDefaultTimeout(15000)

const settle = async () => {
  await p.waitForLoadState('networkidle')
  await p.waitForTimeout(600)
}
const go = async path => { await p.goto(BASE + path); await settle() }
const click = async locator => { await locator.click(); await settle() }

// Numbered outlines around what the reader should look at or click
async function mark(locators) {
  const boxes = []
  for (const locator of locators) {
    await locator.waitFor()
    boxes.push(await locator.boundingBox())
  }
  await p.evaluate(boxes => {
    boxes.forEach((b, i) => {
      const ring = document.createElement('div')
      ring.className = 'manual-mark'
      ring.style.cssText = `position:fixed;z-index:2147483647;pointer-events:none;box-sizing:border-box;left:${b.x - 5}px;top:${b.y - 5}px;width:${b.width + 10}px;height:${b.height + 10}px;border:3px solid #d2481f;border-radius:12px`
      if (boxes.length > 1) {
        const n = document.createElement('span')
        n.textContent = i + 1
        n.style.cssText = 'position:absolute;left:-13px;top:-13px;width:24px;height:24px;border-radius:50%;background:#d2481f;color:#fff;font:700 13px/24px system-ui;text-align:center'
        ring.appendChild(n)
      }
      // Inside an open dialog, so it is drawn above it
      ;(document.querySelector('[role=dialog]') ? document.body : document.documentElement).appendChild(ring)
    })
  }, boxes)
}

const taken = []
/**
 * @param name   file name without .png
 * @param marks  locators to outline, numbered in order when there is more than one
 * @param frame  locator to crop to (a dialog, a card); the whole window when omitted
 */
async function shot(name, { marks = [], frame } = {}) {
  await p.evaluate(() => document.activeElement?.blur())
  await p.mouse.move(0, 0)
  if (frame) await frame.scrollIntoViewIfNeeded()
  await p.waitForTimeout(300)
  await mark(marks)
  let clip
  if (frame) {
    const b = await frame.boundingBox()
    const pad = 16, view = p.viewportSize()
    const x = Math.max(0, b.x - pad), y = Math.max(0, b.y - pad)
    clip = { x, y, width: Math.min(view.width - x, b.width + pad * 2), height: Math.min(view.height - y, b.height + pad * 2) }
  }
  await p.screenshot({ path: `${out}/${name}.png`, clip, animations: 'disabled' })
  await p.evaluate(() => document.querySelectorAll('.manual-mark').forEach(e => e.remove()))
  taken.push(name)
}

/** Write a spreadsheet fixture into the work folder and return its path */
function xlsx(fileName, rows) {
  const book = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), 'Statement')
  XLSX.writeFile(book, fileName)
  return fileName
}

/** For Better Auth's routes, which do not wrap their answer */
async function api0(path, body) {
  const res = await p.request.post(API + path, { data: body, headers: { origin: BASE } })
  if (!res.ok()) throw new Error(`${path}: ${res.status()} ${await res.text()}`)
}

/** Set something up through the API, when the page is not about doing it */
async function api(path, body, method = 'POST') {
  const res = await p.request.fetch(API + path, { method, data: body, headers: { origin: BASE } })
  const json = await res.json()
  if (!json.success) throw new Error(`${path}: ${json.error?.message}`)
  return json.data
}

/** The HDFC account and nine transactions from the import page */
async function importSample() {
  await api('/v1/accounts', {
    accountName: 'HDFC Salary', accountType: 'bank', bankId: 'hdfc_savings', bankName: 'HDFC Bank',
    cardFirst4: '5010', cardLast4: '4826',
  })
  await go('/statements')
  await click(t.button('Upload Statement'))
  await click(p.locator('#account-select-trigger'))
  await click(p.getByRole('option', { name: /HDFC Salary/ }))
  await p.locator('input[type=file]').setInputFiles(xlsx(fileName, statementRows()))
  await click(t.button(/Confirm Import/))
  await p.getByRole('dialog').waitFor({ state: 'hidden' })
  await p.locator('[data-sonner-toast]').first().waitFor({ state: 'hidden' })
}

const t = {
  user: USER, p, go, click, shot, xlsx, settle, api, importSample,
  /** Open the settings window on one of its tabs */
  async settings(tab) {
    await click(p.getByText(USER.email).first())
    await click(p.getByRole('dialog').getByRole('button', { name: tab, exact: true }))
  },
  button: (name, exact) => p.getByRole('button', { name, exact }).first(),
  dialog: () => p.getByRole('dialog').last(),
}

try {
  if (!standalone) {
    await go('/login')
    await p.locator('input[type=email]').fill(USER.email)
    await p.locator('input[type=password]').fill(USER.password)
    await p.locator('button[type=submit]').click()
    await p.waitForURL('**/dashboard')
  } else if (page.signUp !== false) {
    await api0('/api/auth/sign-up/email', USER)
  }

  // A page with `stills` writes its own files elsewhere
  if (!page.stills) {
    fs.mkdirSync(out, { recursive: true })
    // Replace the scripted images; hand-taken ones (manual-*.png) stay
    for (const file of fs.readdirSync(out)) if (!file.startsWith('manual-')) fs.rmSync(`${out}/${file}`)
  }
  await go(page.start)
  await page.run(t)
  console.log(page.stills ? `${id}: stills written` : `${id}: ${taken.length} screenshots in ${out}`)
} catch (error) {
  console.log('FAIL', id, error.message.split('\n').slice(0, 6).join(' | '), error.stack.match(/pages\/[\w-]+\.mjs:\d+/)?.[0] ?? '')
  await p.screenshot({ path: `fail-${id}.png` }).catch(() => {})
  process.exitCode = 1
} finally {
  await browser.close()
}
