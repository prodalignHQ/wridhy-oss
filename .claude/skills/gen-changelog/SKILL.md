---
name: gen-changelog
description: Generate the changelog for the version in the root package.json, covering everything since the previous release tag. Writes docs/changelogs/v<version>.md and updates the index in docs/changelogs/README.md. Use when the user runs /gen-changelog or asks for a changelog or release notes.
argument-hint: "[base-ref]"
---

# gen-changelog

Write the changelog for the version being worked on: the `version` in the root
`package.json`. It covers everything since the previous release tag (for
example `v1.1.0..HEAD` for version `1.2.0`). There is one file per version, and
re-running it rewrites that file with the latest range.

Releasing: run `scripts/bump-version.sh <version>` (sets the root and every
workspace `package.json`), run this skill, merge, then tag `v<version>`. The next run then compares against that tag.

## 1. Collect the changes

From the repository root, run:

```bash
bash .claude/skills/gen-changelog/scripts/collect-changes.sh [base-ref]
```

Pass `base-ref` (a tag, branch or commit) only if the user gave one. The script
prints the version, date, comparison range, commits and changed files.

- If it reports `NOTHING_TO_LOG`, tell the user and stop. Write no files.
- If it fails, show the error and ask which base ref to use.

## 2. Read the diff

Commit messages are a starting point, not the source of truth. Read the actual
changes with `git diff <range> -- <path>`, using the range the script printed.
Read large diffs a folder at a time, and skip lockfiles and generated files.

Describe the **net effect** of the range:

- Something added and then removed within the range is not mentioned.
- A fix to a feature introduced in the same range is part of that feature.
- Several commits for one change become one entry.

Only committed work counts. If the script lists uncommitted changes, leave them
out and tell the user.

## 3. Write `docs/changelogs/v<version>.md`

`<version>` is the `version` value from the script. Rewrite the whole file
(the range always runs from the previous tag to `HEAD`).

```markdown
# v<version>

`<base short sha>..<head short sha>` · compared with tag `<previous tag>` · <n> commits

<One or two sentences: what this release does.>

### Breaking changes
### Added
### Changed
### Fixed
### Removed
### Security
### Upgrade notes
```

- Include only the headings that have entries.
- **Audience first (60–70% end users, not developers):** Write for people who use
  or deploy the app. Focus on what they can now do and why it matters, not which
  functions, files, or endpoints were touched. Keep developer/API/internal work
  brief and secondary (at the bottom of **Added**, under **Changed**, or omit it
  if nobody would notice).
- **Club and rewrite related changes:** Group related commits, UI screens,
  settings, and edge cases into one cohesive feature entry instead of splitting
  a single capability across multiple bullets.
- **Prioritize the top 4 features under `### Added`:** The landing page's
  "Recently added" section (`WhatsNew.tsx`) pulls the **first 4 list items**
  under `### Added` and displays only each item's **first sentence**. Always:
  1. Place the 4 most impactful, user-facing features first under `### Added`.
  2. Write a crisp, self-contained **first sentence** for each of those 4 items
     (`**Feature Name:** <clear user outcome>.`), putting any extra details in
     subsequent sentences of the same bullet—not as nested sub-bullets (the
     parser flattens sub-bullets into top-level items, which would displace the
     top 4).
  3. Put secondary additions (manual/docs updates, landing page tweaks, API
     endpoints) after the top 4.
- **Entry format:** Start each bullet with the area in bold: `**Statements:** ...`
- **Upgrade notes** lists what someone must do after pulling: database schema
  changes (`drizzle-kit push`, SQLite), new or renamed environment variables,
  new dependencies, changed build or Docker steps. Check the files the script
  flags under `review for upgrade notes`.
- State only what the diff shows. Never copy secrets, personal data or email
  addresses into the changelog.
- If the script warns that tag `v<version>` already exists, ask the user whether
  to run `scripts/bump-version.sh` first.

## 4. Update `docs/changelogs/README.md`

Create it if it is missing:

```markdown
# Changelogs

| Version | Summary |
| --- | --- |
```

Add one row per version, newest first, or update the row for this version:

```markdown
| [v<version>](./v<version>.md) | <summary, one line> |
```

Do not remove or rewrite other rows.

## 5. Report

Tell the user the comparison range used, the files written, and anything left
out (such as uncommitted changes). Do not commit unless asked.
