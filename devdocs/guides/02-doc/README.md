# The user manual

Instructions for Claude. The manual is step-by-step pages with screenshots, for people getting Wridhy to work.
The screenshots are taken from the real app by script, so they can be retaken after any change.

- Pages: `docs/manual/<page>.md`, images in `docs/manual/images/<page>/`
- Site: `/docs` on the landing site renders the same markdown (`apps/landing/lib/manual.ts`)
- Scripts: `devdocs/guides/02-doc/scripts/` (`pages/<page>.mjs` takes one page's screenshots)
- State: `devdocs/guides/02-doc/state.json`, the commit each page was captured at
- Skill: `/update-manual`
- Needs: Docker, pnpm, Node

## Commands

From the repo root:

```bash
devdocs/guides/02-doc/scripts/run.sh stale              # pages whose screens changed
devdocs/guides/02-doc/scripts/run.sh import-statement   # retake one page's screenshots
devdocs/guides/02-doc/scripts/run.sh all                # retake every page's
devdocs/guides/02-doc/scripts/run.sh check              # pages and images agree
```

`run.sh` does everything: a fresh `wridhy_docs` database (never the one in `apps/api/.env`),
a production build of the web app, both servers, the screenshots, and it stops the servers again.
A page with `app: 'standalone'` is captured from the single-file app instead (needs Bun), built
from a temporary copy. It refuses to start if a port it needs is taken; `STANDALONE_PORT=3100` moves
the standalone app off 3000. `KEEP_BUILD=1` skips the build while you
are working on a capture script.

## The plan

| Order | Page | Covers | Status |
|---|---|---|---|
| 1 | `install` | Download, first run, creating your account, macOS and Windows warnings | done |
| 2 | `import-statement` | Add an account, upload, preview, duplicates, errors | done |
| 3 | `connect-gmail` | Google Cloud credentials, connecting, scanning | done |
| 4 | `order-details` | Swiggy and Zomato from email, Blinkit from the browser | done |
| 5 | `categories-and-rules` | Fixing categories, writing rules | done |
| 6 | `household` | People, splitting, giving your partner a login | done |
| 7 | `net-worth` | Assets, snapshots, CAS and Zerodha sync | done |
| 8 | `salary-and-income` | Employers, hikes, financial years | done |
| 9 | `insights` | Reading a month, comparing categories | done |
| 10 | `backup-and-update` | Where data lives, backups, updating, troubleshooting | done |

The manual describes the code's version, which can be ahead of the latest release: mark newer
features "from version X". `docs/installation-non-dev.md` overlaps pages 1, 3 and 7. When a manual page
replaces part of it, point to the page instead of keeping two copies.

## Writing a page

Frontmatter is `title`, `summary` and `order` (the column above), one line each.

## Chapter links

The pages are chapters read in `order`. The site adds "Chapter n of N" and previous/next links to
each one, so a reader never has to go back to the index to continue.

- `order` runs from 1 with no gaps or repeats (`run.sh check` fails otherwise). Adding or moving a
  chapter means renumbering the ones after it, here in the plan too.
- Do not write "Next:" or "Previous:" lines in a page. The site already shows them.
- Do link inside the text where the reader needs another chapter, to the section if possible
  (`import-statement.md#2-add-the-account`). After renaming a heading, search the other pages for
  its old anchor.

- Write for someone who does not write code. Name buttons exactly as the screen does, in bold.
- One task per page, numbered `##` steps, one screenshot per decision.
- End with "If something goes wrong", using the app's real error messages.
- Say only what you have checked in the app or its code. Never guess a bank's or Google's menus.
- Link to other pages as `other-page.md`; the site rewrites it.
- Markdown only: no HTML, and no GitHub `> [!TIP]` callouts (the site does not render them).

## Landing stills

`run.sh landing-stills` is not a chapter. It writes two of the landing page's stills from the running
app: `privacy-and-themes.webp` (privacy mode on, light and dark on one screen) and `holdings-sync.webp`. The others
are video frames (`01-video/scripts/still.sh`).

## Videos

A chapter works without video. Where one exists on YouTube, link it on its own line under the step
it shows: `[Watch: <what it shows> (video)](https://youtu.be/...)`. Plain markdown only: no embed
and no YouTube thumbnail, so the site loads nothing from Google. Never commit a video for the
manual. `/record-demos` records into `devdocs/guides/01-video/uploads/`, and the user uploads it
and sends the link.

## Writing its capture script

Copy `scripts/pages/import-statement.mjs`. A page exports:

| Field | Meaning |
|---|---|
| `app` | `'standalone'`: the downloaded app. Omit for the server |
| `signUp` | Standalone only. `false` if the page's own steps create the account |
| `seed` | `'fresh'`: a brand-new account. `'demo'`: a year of sample data |
| `start` | The path to open after signing in |
| `sources` | Files and folders whose changes can change these screenshots (used by `stale`) |
| `run(t)` | The steps. `t.shot(name, { marks, frame })` saves `images/<page>/<name>.png` |

`marks` outlines what to click (numbered when there is more than one, to match a numbered list
in the text). `frame` crops to a dialog or card. `t` also has `go`, `click`, `button`, `dialog`,
`xlsx` (writes a spreadsheet fixture), `settings(tab)`, `api(path, body)`, `importSample()` and the Playwright
page `p`. Shared sample data is in `scripts/fixtures.mjs`. Google is mocked by the video recorder's
stand-in; its sample emails are dated December 2026.

The script name must equal the page name. Do not hardcode dates: derive them from today.

## Screens outside the app

Google Cloud Console, macOS security prompts and Windows SmartScreen cannot be captured here.
Ask the user for those screenshots, with personal details blurred, and keep them in
`docs/manual/images/<page>/manual-<name>.png`; retaking a page keeps files named `manual-*`.
Never draw or imitate a vendor's screen. Until then, describe the step in words.

## Rules

- Never use a real inbox, real statements or real financial data.
- Mock only external services. Everything on screen must be the real app.
- Look at every screenshot before calling a page done: a script that finishes can still have
  shot the wrong thing.
- Report app bugs and confusing screens you notice. Do not work around them silently.
