// Not a manual chapter: the landing page's stills that a video frame cannot give.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'

const dest = `${process.env.REPO}/apps/landing/public/stills`

export default {
  seed: 'demo',
  start: '/dashboard',
  stills: true, // writes to the landing site, not to docs/manual/images
  viewport: { width: 1280, height: 720 },
  sources: [
    'apps/web/components/theme',
    'apps/web/app/globals.css',
    'apps/web/app/(app)/dashboard',
    'apps/web/components/dashboard',
    'apps/web/components/privacy',
    'apps/web/app/(app)/networth',
    'apps/web/components/networth',
  ],
  async run({ p, go, click }) {
    const capture = async () => {
      await p.mouse.move(0, 0)
      await p.waitForTimeout(1500) // let charts finish drawing
      return p.screenshot({ animations: 'disabled' })
    }
    const save = (png, name) => {
      fs.writeFileSync(`${name}.png`, png)
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${name}.png`, '-vf', 'scale=1280:-2',
        '-c:v', 'libwebp', '-quality', '82', `${dest}/${name}.webp`])
    }

    // One screen with privacy mode on, in both themes, split on a slant.
    // The app's "auto" theme follows the system.
    await p.keyboard.press('Alt+p')
    await p.locator('[data-sonner-toast]').first().waitFor({ state: 'hidden' })
    const light = await capture()
    await p.emulateMedia({ colorScheme: 'dark' })
    const dark = await capture()
    await p.emulateMedia({ colorScheme: 'light' })
    const split = await p.context().newPage()
    await split.setViewportSize({ width: 1280, height: 720 })
    const img = (png, style = '') =>
      `<img src="data:image/png;base64,${png.toString('base64')}" style="position:absolute;inset:0;width:1280px;height:720px;${style}">`
    await split.setContent(`<body style="margin:0">${img(light)}${img(dark, 'clip-path:polygon(58% 0,100% 0,100% 100%,42% 100%)')}
      <svg style="position:absolute;inset:0" width="1280" height="720"><line x1="742.4" y1="0" x2="537.6" y2="720" stroke="#8fbfa3" stroke-width="3"/></svg>`)
    save(await split.screenshot(), 'privacy-and-themes')
    await split.close()

    await p.keyboard.press('Alt+p') // privacy mode off again
    await p.locator('[data-sonner-toast]').first().waitFor({ state: 'hidden' }).catch(() => {})

    // Holdings sync: the top of one person's Net Worth, where the synced totals land
    await go('/networth')
    await click(p.getByRole('button', { name: /\(Self\)/ }).first())
    save(await capture(), 'holdings-sync')
  },
}
