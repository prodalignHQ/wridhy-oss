---
name: record-demos
description: Update the demo videos in docs/media/ to match the changes since they were last recorded. Finds what changed in the current version's changelog, works out which clips to re-record or add, records and checks them. Use when the user runs /record-demos or asks to re-record, refresh or add demo videos.
argument-hint: "[clip-name... | all]"
---

# record-demos

Bring the demo videos up to date with the app.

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

A change to shared layout or components (sidebar, header, theme, `components/ui`)
can affect many clips. If it is visible in most of them, re-record `all`.

The full walkthrough, `docs/media/walkthrough.mp4`, is separate from the clips.
If a change shows in it (a theme or colour change always does), tell the user and
re-record it with `devdocs/guides/01-video/walkthrough/run.sh all`, as
`devdocs/guides/01-video/walkthrough/README.md` describes.

Show the user the list, with one line of reason per clip, before recording.
Carry on without waiting, except to **retire** a clip: ask first, since that
deletes its files (from `docs/media/` and `apps/landing/public/media/`), its
README section, and its entry in `apps/landing/lib/features.ts` (the category list,
and `showcase` if it was one of the three front-page clips).

If no clip is affected, go to step 4.

## 3. Record

Follow the guide's steps in order. In particular:

- **Stop and ask** if the database holds anything but demo data. Seeding deletes data.
- Check the hardcoded dates before recording.
- If port 3000 or 3001 is already taken, ask. Do not kill processes you did not start.
- New clip: add it to `clips.mjs`, then add it to the root `README.md`, as the
  guide describes, and add the matching entry to
  `apps/landing/lib/features.ts`: put it in the fitting category, and set
  `since` to the current version if it is new in this release. Seed data it
  needs goes in the demo seed; tell the user.
- Broken selector: fix it in `clips.mjs`. Fix captions that no longer match.
- Make a contact sheet for **every** recorded clip and look at it. A clip that
  ran without errors is not proof it shows the right thing.
- Sync `.webp` files to the landing site: copy updated `.webp`s from
  `docs/media/` to `apps/landing/public/media/` (and remove any retired `.webp`
  files from `apps/landing/public/media/` and
  `apps/landing/lib/features.ts`). If `apps/landing` changed,
  verify with `pnpm --filter @wridhy/landing build`.
- Finish as the guide says: reset the data and stop the servers you started.

## 4. Save state

Only when every affected clip is recorded and checked:

- `recorded_commit`: the short SHA of `HEAD` at recording time.
- `last_changelog`: `v<version> <base>..<head>` of the newest pending changelog.

If any clip failed, or the user named specific clips, leave the state unchanged
so the next run picks up the rest. (A successful `all` run does update it.)

## 5. Report

List the clips re-recorded, added or skipped and why, any app bugs seen while
recording, and the state saved. Do not commit unless asked.
