# The full walkthrough video

One 1080p video, about six minutes, from first
sign-up to insights, with zoom and pan, chapter cards and captions. It has no
sound. It is published on YouTube (https://youtu.be/lg3pnPpChS0) and linked from the README and
the landing site; new renders go to `../uploads/`, which git ignores.

| File | What it does |
|---|---|
| `story.mjs` | The script: seven chapters, with their captions and camera moves |
| `record.mjs` | Records a chapter: screen footage, plus a timeline of clicks and cues |
| `render.py` | Composes the video: camera, pointer, captions, cards, progress bar |
| `overlays.mjs` | Draws the titles and captions (fonts come from Google Fonts) |
| `fixtures.mjs` | Made-up statements |

The Google and Zerodha stand-ins are the ones the feature clips use
(`../scripts/gmail/`). Needs Docker, pnpm, Node, Python 3 and ffmpeg.

## Re-record it

After a change to the app, including its colours:

```bash
devdocs/guides/01-video/walkthrough/run.sh all
```

That is all: with Docker running and ports 3000 and 3001 free, it builds the web
app, starts both servers with the Google stand-in, records the seven chapters,
renders the video to `devdocs/guides/01-video/uploads/walkthrough.mp4` and stops the servers. Add
`OUT=/some/file.mp4` to write elsewhere. Then watch it: a run that finishes can
still show the wrong thing.

It uses its own database, `wridhy_video`, on the Postgres from
`docker-compose.yml`, and creates and drops it as needed. Your data is not touched.

### Colours

- **The app's colours** need nothing: the footage is the real app.
- **The video's own colours** (title cards, backdrop, captions, progress bar) are
  in `theme.json`. They only need `run.sh render`.
- **The logo** on the cards is `apps/landing/public/wridhy-mark.png`.
- The Google and Zerodha stand-in pages have their colours in `story.mjs`.

### One chapter at a time

When a chapter fails, or you are editing the script, start the two servers
yourself and record from that chapter on. The API, in one terminal:

```bash
cd apps/api && DATABASE_URL=postgres://momoney:momoney_dev@localhost:5432/wridhy_video \
  GOOGLE_CLIENT_ID=demo-client GOOGLE_CLIENT_SECRET=demo-secret EMAIL_PROVIDER=console \
  pnpm exec tsx --import /tmp/wridhy-walkthrough/gmail/mock-google.mjs src/index.ts \
  > /tmp/wridhy-walkthrough/api.log 2>&1
```

The log file matters: the recorder reads the email verification link from it.
The web app, in another: `cd apps/web && pnpm exec next start -p 3000`. Then:

```bash
devdocs/guides/01-video/walkthrough/run.sh record rules     # from this chapter on
devdocs/guides/01-video/walkthrough/run.sh render
```

A failed chapter leaves `fail-<chapter>.png` in `/tmp/wridhy-walkthrough`. To
check one frame without rendering everything, from that folder after a render:

```bash
venv/bin/python render.py --still 95 frame.png $(node story.mjs)
```

## Editing

- Captions, order and camera moves are all in `story.mjs`. Changing them means
  recording again from that chapter.
- Speed (`PACE`), card lengths and layout are at the top of `render.py`, and
  only need a new render.
- A renamed button or a moved control makes a chapter fail at that step: fix the
  selector in `story.mjs`.
- The first six chapters build one household from nothing. For the last,
  `run.sh` swaps in the demo seed so there is a year of data to show.
- Dates are hardcoded to December 2026: `fixtures.mjs`, the month `2026-11` and
  the captions in `story.mjs`, and the files listed in the parent README.
