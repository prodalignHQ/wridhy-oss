// Draws the title cards, captions, chapter labels and pointer as transparent
// images, in the app's own fonts. render.py places and animates them.
import { chromium } from "playwright";
import fs from "node:fs";

const ids = process.argv.slice(2);
const theme = JSON.parse(fs.readFileSync("theme.json", "utf8"));
const chapters = ids.map((id) =>
  JSON.parse(fs.readFileSync(`timeline-${id}.json`, "utf8")),
);
const logo = `data:image/png;base64,${fs.readFileSync(`${process.env.REPO}/apps/landing/public/wridhy-mark.png`).toString("base64")}`;

fs.rmSync("overlays", { recursive: true, force: true });
fs.mkdirSync("overlays");

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

await page.setContent(`<!doctype html><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Caladea:wght@700&family=Mulish:wght@500;600;700&display=block">
<style>
  html,body{margin:0;background:transparent;font-family:Mulish,system-ui,sans-serif;color:${theme.text}}
  .layer{width:1920px;height:1080px;position:relative}
  .at{position:absolute;left:0;width:1920px;text-align:center}
  h1{font-family:Caladea,Georgia,serif;font-weight:700;margin:0;letter-spacing:-.01em}
  .sub{font-size:32px;font-weight:500;color:${theme.accent}}
  .kicker{font-size:22px;font-weight:700;letter-spacing:.24em;text-transform:uppercase;color:${theme.kicker}}
  .fine{font-size:20px;font-weight:500;color:${theme.muted}}
  .pill{display:inline-block;white-space:nowrap;border-radius:999px;background:${theme.text};color:${theme.ink};font-weight:700;font-size:25px;padding:13px 30px;box-shadow:0 10px 28px rgba(0,0,0,.35)}
  .label{display:inline-block;white-space:nowrap;border-radius:999px;background:${theme.ink}eb;border:1px solid ${theme.accent}47;color:${theme.accent};font-weight:700;font-size:17px;padding:9px 18px}
  .label b{color:${theme.text};margin-right:10px}
</style><body></body>`);
await page.evaluate(() => document.fonts.ready);

async function draw(file, html, { clip = false } = {}) {
  await page.evaluate((html) => (document.body.innerHTML = html), html);
  await page.evaluate(() =>
    Promise.all([
      document.fonts.ready,
      ...[...document.images].map((i) => i.decode().catch(() => {})),
    ]),
  );
  const target = clip ? page.locator("#clip") : page;
  await target.screenshot({
    path: `overlays/${file}.png`,
    omitBackground: true,
  });
}
const layer = (top, inner) =>
  `<div class="layer"><div class="at" style="top:${top}px">${inner}</div></div>`;

// Cards: each is a stack of layers that slide in one after another
const cards = {};
const card = async (name, parts) => {
  cards[name] = [];
  for (const [i, [top, inner]] of parts.entries()) {
    await draw(`card-${name}-${i}`, layer(top, inner));
    cards[name].push(`card-${name}-${i}.png`);
  }
};
await card("intro", [
  [250, `<img src="${logo}" style="height:120px">`],
  [410, `<h1 style="font-size:132px">Wridhy</h1>`],
  [
    600,
    `<div class="sub" style="font-size:38px">Your household's money, on your own computer</div>`,
  ],
  [700, `<div class="kicker">From first login to insights</div>`],
  [
    990,
    `<div class="fine">Recorded in the real app with made-up data. Google and Zerodha screens are labelled stand-ins.</div>`,
  ],
]);
await card("outro", [
  [280, `<img src="${logo}" style="height:110px">`],
  [430, `<h1 style="font-size:96px">Make sense of your money</h1>`],
  [
    590,
    `<div class="sub">Self-hosted and open source. Your data stays with you.</div>`,
  ],
  [
    690,
    `<span class="pill" style="font-size:28px">github.com/rohanrmallya/wridhy-oss</span>`,
  ],
]);
for (const c of chapters) {
  await card(c.id, [
    [
      390,
      `<div class="kicker">Chapter ${c.number} of ${chapters.length}</div>`,
    ],
    [445, `<h1 style="font-size:88px">${esc(c.title)}</h1>`],
    [590, `<div class="sub">${esc(c.sub)}</div>`],
  ]);
}

const labels = {};
for (const c of chapters) {
  labels[c.id] = `label-${c.id}.png`;
  await draw(
    `label-${c.id}`,
    `<div id="clip" style="display:inline-block;padding:6px"><span class="label"><b>${c.number}</b>${esc(c.title)}</span></div>`,
    { clip: true },
  );
}

const captions = {};
const texts = new Set(
  chapters.flatMap((c) =>
    c.events.filter((e) => e.type === "caption" && e.text).map((e) => e.text),
  ),
);
for (const [i, text] of [...texts].entries()) {
  captions[text] = `caption-${i}.png`;
  await draw(
    `caption-${i}`,
    `<div id="clip" style="display:inline-block;padding:14px 18px 20px"><span class="pill">${esc(text)}</span></div>`,
    { clip: true },
  );
}

await draw(
  "cursor",
  `<div id="clip" style="display:inline-block;width:96px;height:96px"><svg viewBox="0 0 24 24" width="96" height="96" style="filter:drop-shadow(0 1px 1.5px rgba(0,0,0,.4))"><path d="M4 2l15 12-7 .8-3.6 6.4z" fill="#111" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg></div>`,
  { clip: true },
);

fs.writeFileSync("overlays.json", JSON.stringify({ cards, labels, captions }));
await browser.close();
