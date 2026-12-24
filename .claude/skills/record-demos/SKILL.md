---
name: record-demos
description: Keep the videos and feature stills current. Re-records the three headline clips in docs/media/, and records new-feature videos and the walkthrough into a gitignored folder for the user to upload to YouTube, then adds the links they send back to the manual. Use when the user runs /record-demos, asks to re-record, refresh or add demo videos, or shares a YouTube link for one.
argument-hint: "[clip-name... | all]"
---

# record-demos

Bring the demo videos and stills up to date with the app.

| What | Where it goes | Shown on |
| --- | --- | --- |
| Three headline clips: `dashboard`, `gmail-sync`, `order-details` | `docs/media/`, committed | README, landing page |
| A still per other feature | `apps/landing/public/stills/`, committed | Landing page |
| New-feature videos | `devdocs/guides/01-video/uploads/`, gitignored, then YouTube | Manual |
| Full walkthrough | `uploads/`, then YouTube | README, landing page, manual index |

Never commit a video other than the three headline clips, and never add a fourth without dropping one.

**The user sent a YouTube link:** skip to step 4.

**Read `devdocs/guides/01-video/README.md` first.** It is the authority on how to
record: setup, servers, date fixes, checks and rules. This skill only decides
*what* to record and keeps track of it.

State lives in `devdocs/guides/01-video/state.txt`:

- `recorded_commit`: the videos reflect the app as of this commit.
- `last_changelog`: the newest changelog taken into account, as `v<version> <base>..<head>`.

Changelogs are one file per version (`docs/changelogs/v<version>.md`). Only the
diff `recorded_commit..HEAD` is ever recorded: clips for features already
recorded, including those from earlier versions, are left alone.

## 1. Find what is new

The version in play is the root `package.json` `version`.

```bash
bash .claude/skills/record-demos/scripts/pending-changelogs.sh
```

If the user named clips (or `all`), record those: still run the script, then skip
to step 3.

- **App commits with no changelog** (the version's changelog is out of date): run
  the `gen-changelog` skill, then run the script again. Commits that
  changelog leaves out as internal may still be listed; carry on.
- **Uncommitted app changes:** they would appear in the videos. Ask the user
  whether to commit or stash them first.
- **Not in this checkout:** mention these and ignore them.
- **Nothing pending and nothing missing:** say the videos are up to date and stop.

## 2. Decide which clips are affected

Read each pending changelog, then check it against the code:

```bash
git diff <recorded_commit>..HEAD --stat -- apps/web apps/api packages
```

Changelogs omit refactors that can still move a button or change a label, so the
diff counts too. Compare it with what each clip in
`devdocs/guides/01-video/scripts/clips.mjs` visits, clicks and captions.

| Verdict | When |
| --- | --- |
| Re-record | A screen the clip shows looks or behaves differently, or a selector or caption is now wrong |
| New clip | A user-facing feature that no clip shows |
| Retire | The feature a clip shows was removed |
| Nothing | No visible difference |

For a feature that is not a headline, a visible change means a new **still**, not a new video.
A published video is re-recorded only if the user asks.

A change to shared layout or components (sidebar, header, theme, `components/ui`) affects the
headline clips and most stills.

The walkthrough is for big releases. If it now shows something wrong or badly dated, say so and
ask before running `devdocs/guides/01-video/walkthrough/run.sh all`.

Show the user the list, with one line of reason per item, before recording. Carry on without
waiting, except to **retire** a feature: ask first, since that deletes its files, its README line
and its entry in `apps/landing/lib/features.ts`.

If nothing is affected, go to step 5.

## 3. Record

Follow the guide's steps in order. In particular:

- **Stop and ask** if the database holds anything but demo data. Seeding deletes data.
- Check the hardcoded dates before recording.
- If port 3000 or 3001 is already taken, ask. Do not kill processes you did not start.
- New feature: add its clip to `clips.mjs` and record it (it lands in `uploads/`). Make its still
  with `scripts/still.sh`, add it under "More" in the root `README.md`, and to
  `apps/landing/lib/features.ts` with `still`, `howTo` if a manual chapter covers it, and `since`
  set to the current version. Seed data it needs goes in the demo seed; tell the user.
- Two stills are not video frames: `privacy-and-themes` (light and dark) and `holdings-sync`.
  Remake them with `devdocs/guides/02-doc/scripts/run.sh landing-stills`, never with `still.sh`.
- Broken selector: fix it in `clips.mjs`. Fix captions that no longer match.
- A re-recorded headline clip: copy its `.mp4` (and `.webp`) from `docs/media/` to
  `apps/landing/public/media/`, which is what the landing page plays.
- Make a contact sheet for **every** recorded video and look at it, and open every new still.
- If `apps/landing` changed, verify with `pnpm --filter @wridhy/landing build`.
- For each video in `uploads/`, give the user its path, a suggested YouTube title and a two-line
  description, and ask them to upload it and send the link. Never upload it yourself.
- Finish as the guide says: reset the data and stop the servers you started.

## 4. Post the YouTube links

For a feature video, add a line on its own to the manual chapter that covers it, under the step it
shows (follow "Videos" in `devdocs/guides/02-doc/README.md`; use `update-manual` if no chapter
covers the feature yet):

```markdown
[Watch: split a payment (video)](https://youtu.be/...)
```

For a new walkthrough, replace the old link everywhere: `WALKTHROUGH_URL` in
`apps/landing/lib/utils.ts` (the player on the landing page and manual index), the root `README.md`, and `walkthrough/README.md`. Update the
duration if it changed, and its thumbnail: `docs/media/walkthrough.jpg` (a frame of the title
card) and `scripts/still.sh <video> 2.5 walkthrough`.

## 5. Save state

Only when every affected clip is recorded and checked:

- `recorded_commit`: the short SHA of `HEAD` at recording time.
- `last_changelog`: `v<version> <base>..<head>` of the newest pending changelog.

If any clip failed, or the user named specific clips, leave the state unchanged
so the next run picks up the rest. (A successful `all` run does update it.)

## 6. Report

List the clips and stills remade, added or skipped and why, videos waiting to be uploaded, any app bugs seen while
recording, and the state saved. Do not commit unless asked.
