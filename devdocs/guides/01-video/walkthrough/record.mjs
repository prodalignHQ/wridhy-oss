// Records one chapter of the walkthrough as raw footage plus a timeline of what
// happened in it. Zoom, cursor, captions and titles are all added later by
// render.py, so nothing is drawn into the page.
import { chromium } from 'playwright'
import fs from 'node:fs'

export const BASE = 'http://localhost:3000'
const W = 1440
const H = 810
const SCALE = 2
const MAX_ZOOM = 1.65

const now = () => Date.now() / 1000
const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))

export async function open(chapter) {
  const browser = await chromium.launch({ args: [`--force-device-scale-factor=${SCALE}`, '--hide-scrollbars'] })
  const ctx = await browser.newContext({
    viewport: null,
    storageState: fs.existsSync('state.json') ? 'state.json' : undefined,
    colorScheme: 'light',
    acceptDownloads: true,
  })
  let p
  let cdp
  let recording = false
  const frames = []
  const events = []
  const dir = `frames-${chapter}`
  fs.rmSync(dir, { recursive: true, force: true })
  fs.mkdirSync(dir)
  let cam = { cx: W / 2, cy: H / 2, z: 1 }
  let pos = [W / 2 + 40, H / 2 + 60]

  const log = (type, data = {}) => events.push({ type, t: now(), ...data })
  const wait = ms => p.waitForTimeout(ms)

  async function attach(page) {
    if (cdp) await cdp.send('Page.stopScreencast').catch(() => {})
    p = page
    p.setDefaultTimeout(15000)
    await p.setViewportSize({ width: W, height: H })
    await p.bringToFront()
    cdp = await ctx.newCDPSession(p)
    const session = cdp
    session.on('Page.screencastFrame', async f => {
      const file = `${dir}/${String(frames.length).padStart(6, '0')}.jpg`
      frames.push({ file, t: f.metadata.timestamp })
      fs.writeFileSync(file, Buffer.from(f.data, 'base64'))
      await session.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {})
    })
    if (recording) await cast()
  }
  const cast = () =>
    cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: W * SCALE, maxHeight: H * SCALE })

  // ── Camera ────────────────────────────────────────────────────────────────
  function setCam(next, dur) {
    cam = next
    log('cam', { ...next, dur })
  }
  const wide = (dur = 0.9) => setCam({ cx: W / 2, cy: H / 2, z: 1 }, dur)

  // Frame one or more elements. `zoom` caps how close the camera goes.
  async function shot(target, { zoom = 1.5, pad = 48, dur = 1.0, dx = 0, dy = 0 } = {}) {
    const boxes = []
    for (const loc of [target].flat()) {
      await loc.waitFor()
      const bb = await loc.boundingBox()
      if (bb) boxes.push(bb)
    }
    if (!boxes.length) return
    const x0 = Math.min(...boxes.map(b => b.x))
    const y0 = Math.min(...boxes.map(b => b.y))
    const x1 = Math.max(...boxes.map(b => b.x + b.width))
    const y1 = Math.max(...boxes.map(b => b.y + b.height))
    // The bottom of the view is left free for the caption
    const fit = Math.min(W / (x1 - x0 + pad * 2), (H * 0.88) / (y1 - y0 + pad * 2))
    const z = clamp(Math.min(fit, zoom), 1, MAX_ZOOM)
    setCam({ cx: (x0 + x1) / 2 + dx, cy: (y0 + y1) / 2 + (H * 0.035) / z + dy, z }, dur)
  }

  // While zoomed in, pan so that whatever is about to be used stays in frame
  function follow(x, y) {
    if (cam.z <= 1.01) return
    const vw = W / cam.z
    const vh = H / cam.z
    const cx = clamp(cam.cx, vw / 2, W - vw / 2)
    const cy = clamp(cam.cy, vh / 2, H - vh / 2)
    // Move only as far as it takes to bring the point inside a small margin
    const rx = vw / 2 - 36
    const ry = vh / 2 - 48
    const nx = clamp(cx, x - rx, x + rx)
    const ny = clamp(cy, y - ry, y + ry)
    if (nx !== cx || ny !== cy) setCam({ cx: nx, cy: ny, z: cam.z }, 0.7)
  }

  // ── Pointer and keyboard ──────────────────────────────────────────────────
  async function moveTo(x, y, ms) {
    const [sx, sy] = pos
    const dur = ms ?? clamp(280 + Math.hypot(x - sx, y - sy) * 0.5, 300, 800)
    const n = Math.max(2, Math.round(dur / 25))
    const t0 = now()
    for (let i = 1; i <= n; i++) {
      const e = ease(i / n)
      await p.mouse.move(sx + (x - sx) * e, sy + (y - sy) * e)
      await wait(14)
    }
    events.push({ type: 'move', t: t0, t1: now(), from: pos, to: [x, y] })
    pos = [x, y]
  }
  async function hover(loc, ms) {
    await loc.waitFor()
    await loc.scrollIntoViewIfNeeded()
    const bb = await loc.boundingBox()
    const x = bb.x + bb.width / 2
    const y = bb.y + bb.height / 2
    follow(x, y)
    await moveTo(x, y, ms)
  }
  async function press(after = 550) {
    log('click', { x: pos[0], y: pos[1] })
    await p.mouse.down()
    await wait(60)
    await p.mouse.up()
    await wait(after)
  }
  async function click(loc, after) {
    await hover(loc)
    await wait(110)
    await press(after)
  }
  async function type(loc, text, { delay = 55, after = 300 } = {}) {
    await click(loc, 120)
    await loc.press('ControlOrMeta+a')
    await loc.pressSequentially(text, { delay })
    await wait(after)
  }
  async function scroll(total, ms = 2000) {
    const n = Math.round(ms / 30)
    let done = 0
    for (let i = 1; i <= n; i++) {
      const target = (total * -(Math.cos((Math.PI * i) / n) - 1)) / 2
      await p.mouse.wheel(0, target - done)
      done = target
      await wait(22)
    }
  }

  // ── Narration and pacing ──────────────────────────────────────────────────
  const say = async (text, hold = 600) => {
    log('caption', { text })
    await wait(hold)
  }
  const hush = () => log('caption', { text: null })
  // Play the footage recorded during `fn` faster than real time
  const fast = async (rate, fn) => {
    const t = now()
    await fn()
    events.push({ type: 'speed', t, t1: now(), rate })
  }
  // Leave what happens during `fn` out of the video
  const cut = async fn => {
    const t = now()
    await fn()
    events.push({ type: 'cut', t, t1: now() })
  }

  const btn = (name, exact) => p.getByRole('button', { name, exact }).first()
  const settle = async () => {
    await p.waitForLoadState('networkidle')
    await wait(700)
  }
  const go = async path => {
    await p.goto(BASE + path)
    await settle()
  }
  const nav = async path => {
    hush()
    wide()
    await click(p.locator(`a[href="${path}"]`).first(), 100)
    await p.waitForURL('**' + path)
    await settle()
  }

  await attach(await ctx.newPage())

  async function start(path) {
    await go(path)
    recording = true
    await cast()
    await wait(400)
    log('start')
    events.push({ type: 'move', t: now(), t1: now(), from: pos, to: pos })
    await p.mouse.move(...pos)
  }
  async function finish(meta) {
    await wait(900)
    log('end')
    await cdp.send('Page.stopScreencast').catch(() => {})
    fs.writeFileSync(`timeline-${chapter}.json`, JSON.stringify({ ...meta, size: [W, H], frames, events }))
    await ctx.storageState({ path: 'state.json' })
    await browser.close()
  }

  return {
    get p() {
      return p
    },
    ctx,
    browser,
    wait,
    start,
    finish,
    switchTo: async page => {
      wide(0)
      await attach(page)
    },
    shot,
    wide,
    moveTo,
    hover,
    click,
    press,
    type,
    scroll,
    say,
    hush,
    fast,
    cut,
    btn,
    go,
    nav,
    settle,
  }
}
