---
name: update-manual
description: Write or update the user manual in docs/manual/ (shown at /docs on the landing site) and retake its screenshots with the scripts in devdocs/guides/02-doc. Use when the user runs /update-manual or asks to write a manual page, add a how-to with screenshots, or refresh the manual after app changes.
argument-hint: "[page-name... | all]"
---

# update-manual

**Read `devdocs/guides/02-doc/README.md` first.** It is the authority on commands, the page
plan, writing rules and capture scripts. This skill only decides what to do.

## 1. Pick the pages

- The user named pages, or `all`: those.
- A page that does not exist yet: write it (step 2).
- Nothing named: run `devdocs/guides/02-doc/scripts/run.sh stale`. If every page is up to
  date, say so, name the next "to do" page in the plan, and stop.

For a stale page, read the diff of the listed files since the commit shown. If nothing visible
or described in the page changed, retaking is optional; say so and move on.

## 2. New page

1. Read the screens and API routes involved, so that every label, format and error is real.
2. Write `devdocs/guides/02-doc/scripts/pages/<page>.mjs`.
3. Write `docs/manual/<page>.md`.
4. Set its status in the README's plan.
5. Place it in the reading order: give it an `order`, renumber the chapters after it, and check
   that its neighbours still read well one after the other. The site builds the previous/next
   links from `order`, so write none by hand (see "Chapter links" in the README).

When rewriting a page, keep its video links. If the screen a video shows has changed, say so in
the report: `record-demos` records a replacement. See "Videos" in the README.

## 3. Capture

```bash
devdocs/guides/02-doc/scripts/run.sh <page>...
```

On failure, look at `/tmp/wridhy-manual/fail-<page>.png`. If port 3000 or 3001 is taken, ask
the user; do not kill processes you did not start.

## 4. Check

1. Open every new or changed screenshot and compare it with the sentence next to it.
2. Re-read the page's text against the app: button names, formats, errors.
3. `devdocs/guides/02-doc/scripts/run.sh check`
4. `pnpm --filter @wridhy/landing build`

## 5. Report

List the pages written or retaken, anything you could not capture or verify, and app problems
noticed on the way. Do not commit unless asked.
