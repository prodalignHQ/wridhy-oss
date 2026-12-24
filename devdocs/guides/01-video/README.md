# Re-recording the README videos

Instructions for Claude. One clip per feature, recorded from the real app on seeded demo data.

- Output: the three headline clips (`dashboard`, `gmail-sync`, `order-details`) go to
  `docs/media/<clip>.mp4` and `<clip>.webp`, shown in the root `README.md` and on the landing page.
  Every other clip goes to `devdocs/guides/01-video/uploads/` (gitignored), to be uploaded to YouTube
- Stills: other features show `apps/landing/public/stills/<clip>.webp` on the landing page
- Scripts: `devdocs/guides/01-video/scripts/` (`clips.mjs` holds one script per clip)
- State: `devdocs/guides/01-video/state.txt` records which commit the videos reflect (`/record-demos` keeps it)
- Needs: Docker, pnpm, Node, Python 3, ffmpeg with `libwebp_anim`

The single full walkthrough (on YouTube) has its own recorder:
see [walkthrough/README.md](walkthrough/README.md). `/record-demos` only re-records it after asking.

## Steps

1. **Check the database.** `DATABASE_URL` in `apps/api/.env` must be the demo database.
   Seeding deletes and recreates `demo@wridhy.io` and `rori@wridhy.io`. If the database holds other users, stop and ask.

2. **Check the dates** (see below) before recording anything.

3. **Set up** (from the repo root):

   ```bash
   docker-compose up -d
   pnpm install
   devdocs/guides/01-video/scripts/run.sh setup
   pnpm --filter web build      # production build: no dev overlays
   ```

4. **Start both servers** as background tasks. The API must load the Google mock,
   with fake credentials so the real ones are never used:

   ```bash
   cd apps/api && GOOGLE_CLIENT_ID=demo-client GOOGLE_CLIENT_SECRET=demo-secret \
     pnpm exec tsx --import /tmp/wridhy-video/gmail/mock-google.mjs src/index.ts
   ```

   ```bash
   cd apps/web && pnpm exec next start -p 3000
   ```

5. **Record.** Every clip re-seeds first, so any one can be redone alone.

   ```bash
   devdocs/guides/01-video/scripts/run.sh all
   devdocs/guides/01-video/scripts/run.sh invoices insights   # just these, into uploads/
   ```

   Set `OUT=/some/dir` to try things without overwriting `docs/media/`.

   For a new still, pick a moment that shows the feature finished, then look at the result:

   ```bash
   devdocs/guides/01-video/scripts/still.sh devdocs/guides/01-video/uploads/invoices.mp4 45 invoices
   ```

6. **Watch what was recorded.** A clip that finishes can still have clicked the wrong thing.
   Make a contact sheet for each, open it, and check every caption matches the screen:

   ```bash
   ffmpeg -i devdocs/guides/01-video/uploads/invoices.mp4 -vf 'fps=1/3,scale=480:270,tile=4x4' -frames:v 1 /tmp/sheet.png
   ```

7. **Finish.** Run `pnpm run db:seed-demo` to reset the data, then stop the two servers you started.

## Dates are hardcoded to December 2026

The seed builds data relative to today, but the scripts name specific months.
Recording in any other month needs these updated:

| File | What to change |
|---|---|
| `clips.mjs` | month input (`2026-11`), previous-month click counts (dashboard, insights), the `Nov` / `November` date filter, snapshot labels (`01 Dec 2026`, `01 Aug 2026`) |
| `mkxlsx.mjs` | statement dates and file name (the name is also used in `clips.mjs`) |
| `gmail/mkpdf.mjs` | statement periods and transaction dates |
| `gmail/mock-google.mjs` | email months, received dates and subjects |

The salary history and financial years in `demo-seed.ts` are fixed too, and stop at 2026.

## When a clip fails

- Look at `/tmp/wridhy-video/fail-<clip>.png`. The error names the line in `clips.mjs`.
- Usually a button label or table column changed. Read the component and fix the selector.
- Row counts in selectors (`9 imported`, `7 imported`) follow the fixture files.

## Adding a clip

Add a `clip('name', '/start-path', async t => { ... })` block in `clips.mjs`, record it,
then make its still, add it under "More" in the root
`README.md` and to `apps/landing/lib/features.ts`. There are only three headline clips: to add one,
drop one.

## The Blinkit clip

`blinkit-sync` runs the real bookmark script against `blinkit-mock.mjs`, which answers for
`https://blinkit.com` inside the browser (Playwright routes). The stand-in page is labelled as
such and does not imitate the vendor's site. Its two orders must equal the two `UPI/BLINKIT/GROCERIES`
debits in `demo-seed.ts` (610 and 850, since the seed rounds amounts to 10). The clip switches the
recording between tabs with `t.switchTo(page)`.

## Rules

- Mock only external services. Everything else on screen must be the real app.
- Never connect a real inbox or use real financial data.
- Keep the Google consent stand-in clearly labelled. Do not imitate Google's page.
- If recording needs an app code change, tell the user what changed and why.
- Report app bugs you notice. Do not hide them without saying so.
