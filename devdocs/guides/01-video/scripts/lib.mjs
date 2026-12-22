import { chromium } from 'playwright'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
export const BASE = 'http://localhost:3000'
export const OUT = process.env.OUT ?? `${process.env.REPO}/docs/media`

export async function open(path) {
  const W = 1440, H = 810
  const b = await chromium.launch({ args: ['--force-device-scale-factor=1.3333333', '--hide-scrollbars'] })
  const ctx = await b.newContext({ viewport: null, storageState: 'state.json', colorScheme: 'light', acceptDownloads: true })
  let p = await ctx.newPage(); p.setDefaultTimeout(12000)
  let cdp = await ctx.newCDPSession(p)
  await p.setViewportSize({ width: W, height: H })
await ctx.addInitScript(() => {
  const boot = () => {
    if (document.getElementById('v-cursor')) return
    const s = document.createElement('style')
    s.textContent = `
      #v-cursor{position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;width:22px;height:22px;filter:drop-shadow(0 2px 3px rgba(0,0,0,.35))}
      .v-ripple{position:fixed;z-index:2147483646;pointer-events:none;width:36px;height:36px;margin:-18px 0 0 -18px;border-radius:50%;border:3px solid #6d7ff0;animation:vr .5s ease-out forwards}
      @keyframes vr{from{transform:scale(.3);opacity:1}to{transform:scale(1.4);opacity:0}}
      #v-cap{position:fixed;left:50%;bottom:28px;transform:translate(-50%,16px);z-index:2147483645;pointer-events:none;background:#0b1533;color:#fff;font-size:21px;font-weight:600;padding:13px 28px;border-radius:999px;box-shadow:0 10px 30px rgba(5,10,30,.35);border:1px solid rgba(255,255,255,.14);opacity:0;transition:.35s;white-space:nowrap}
      #v-cap.on{opacity:1;transform:translate(-50%,0)}
      #v-card{position:fixed;inset:0;z-index:2147483644;pointer-events:none;background:radial-gradient(circle at 50% 35%,#1b2a5e,#070d24 70%);color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;opacity:0;transition:opacity .5s}
      #v-card.on{opacity:1}
      #v-card .logo{width:88px;height:88px;border-radius:24px;background:#b7c6ee;color:#0b1533;font-size:48px;display:flex;align-items:center;justify-content:center;font-weight:700}
      #v-card h1{font-size:64px;font-weight:700;margin:0}
      #v-card p{font-size:24px;color:#b7c6ee;margin:0}`
    document.documentElement.appendChild(s)
    const c = document.createElement('div'); c.id = 'v-cursor'
    c.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M4 2l15 12-7 .8-3.6 6.4z" fill="#111" stroke="#fff" stroke-width="1.6"/></svg>'
    const pos = JSON.parse(sessionStorage.getItem('v-pos') || '[720,420]')
    c.style.translate = `${pos[0]}px ${pos[1]}px`
    document.documentElement.appendChild(c)
    addEventListener('mousemove', e => { c.style.translate = `${e.clientX}px ${e.clientY}px`; sessionStorage.setItem('v-pos', JSON.stringify([e.clientX, e.clientY])) }, true)
    addEventListener('mousedown', e => { const r = document.createElement('div'); r.className = 'v-ripple'; r.style.left = e.clientX + 'px'; r.style.top = e.clientY + 'px'; document.documentElement.appendChild(r); setTimeout(() => r.remove(), 600) }, true)
  }
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', boot); else boot()
})

const wait = ms => p.waitForTimeout(ms)
let pos = [720, 420]
async function moveTo(x, y, ms = 550) {
  const [sx, sy] = pos, n = Math.max(2, Math.round(ms / 22))
  for (let i = 1; i <= n; i++) {
    const t = i / n, e = t < .5 ? 4*t*t*t : 1 - Math.pow(-2*t + 2, 3) / 2
    await p.mouse.move(sx + (x - sx)*e, sy + (y - sy)*e); await wait(14)
  }
  pos = [x, y]
}
async function hover(loc, ms) { await loc.waitFor(); await loc.scrollIntoViewIfNeeded(); const bb = await loc.boundingBox(); await moveTo(bb.x + bb.width/2, bb.y + bb.height/2, ms) }
async function click(loc, after = 600) { await hover(loc); await wait(120); await p.mouse.down(); await wait(60); await p.mouse.up(); await wait(after) }
async function scroll(total, ms = 2200) {
  const n = Math.round(ms / 30); let done = 0
  for (let i = 1; i <= n; i++) {
    const t = i / n, e = -(Math.cos(Math.PI*t) - 1) / 2, target = total*e
    await p.mouse.wheel(0, target - done); done = target; await wait(22)
  }
}
const caption = text => p.evaluate(text => {
  let el = document.getElementById('v-cap')
  if (!el) { el = document.createElement('div'); el.id = 'v-cap'; document.documentElement.appendChild(el) }
  if (!text) return el.classList.remove('on')
  el.textContent = text; el.style.fontFamily = getComputedStyle(document.body).fontFamily; el.offsetWidth; el.classList.add('on')
}, text)

  const btn = (name, exact) => p.getByRole('button', { name, exact }).first()
  const go = async path => { await p.goto(BASE + path); await p.waitForLoadState('networkidle'); await wait(900) }
  const nav = async path => { await click(p.locator(`a[href="${path}"]`).first(), 100); await p.waitForURL('**' + path); await p.waitForLoadState('networkidle'); await wait(700) }
  const type = async (loc, text) => { await click(loc, 150); await loc.press('ControlOrMeta+a'); await loc.pressSequentially(text, { delay: 75 }); await wait(400) }
  const esc = async () => { await p.keyboard.press('Escape'); await wait(500) }
  const say = async (text, hold = 700) => { await caption(text); await wait(hold) }
  const frames = []; let frameDir
  const onFrame = session => async f => {
    const file = `${frameDir}/${String(frames.length).padStart(6, '0')}.jpg`
    frames.push({ file, ts: f.metadata.timestamp }); fs.writeFileSync(file, Buffer.from(f.data, 'base64'))
    await session.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {})
  }
  const startCast = () => cdp.send('Page.startScreencast', { format: 'jpeg', quality: 94, maxWidth: 1920, maxHeight: 1080 })
  async function start(name) {
    await go(path)
    frameDir = `frames-${name}`; fs.rmSync(frameDir, { recursive: true, force: true }); fs.mkdirSync(frameDir)
    cdp.on('Page.screencastFrame', onFrame(cdp))
    await startCast()
    await moveTo(722, 422, 100)
  }
  // Continue the same recording on another tab or window (a popup, a second site)
  async function switchTo(page) {
    await cdp.send('Page.stopScreencast').catch(() => {})
    p = page; p.setDefaultTimeout(12000)
    await p.setViewportSize({ width: W, height: H })
    await p.bringToFront()
    cdp = await ctx.newCDPSession(p)
    cdp.on('Page.screencastFrame', onFrame(cdp))
    await startCast()
  }
  async function finish(name) {
    await wait(1800); await cdp.send('Page.stopScreencast').catch(() => {})
    const end = frames.at(-1).ts + 1.5
    let list = ''
    frames.forEach((f, i) => { list += `file '${f.file}'\nduration ${((frames[i+1]?.ts ?? end) - f.ts).toFixed(4)}\n` })
    list += `file '${frames.at(-1).file}'\n`
    fs.writeFileSync(`list-${name}.txt`, list); fs.mkdirSync(OUT, { recursive: true })
    const ff = args => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args])
    ff(['-f', 'concat', '-safe', '0', '-i', `list-${name}.txt`, '-vf', 'fps=30,scale=1920:1080:flags=lanczos,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', '23', '-movflags', '+faststart', `${OUT}/${name}.mp4`])
    ff(['-i', `${OUT}/${name}.mp4`, '-vf', 'fps=10,scale=1280:-2:flags=lanczos', '-c:v', 'libwebp_anim', '-quality', '72', '-compression_level', '4', '-loop', '0', `${OUT}/${name}.webp`])
    for (const e of ['mp4', 'webp']) console.log(name, e, (fs.statSync(`${OUT}/${name}.${e}`).size / 1e6).toFixed(1), 'MB')
    console.log(name, 'seconds', (end - frames[0].ts).toFixed(0))
    await b.close()
  }
  return { get p() { return p }, ctx, b, switchTo, wait, moveTo, hover, click, scroll, caption, say, btn, go, nav, type, esc, start, finish }
}
