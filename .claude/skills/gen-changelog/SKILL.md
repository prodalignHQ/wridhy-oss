---
name: gen-changelog
description: Generate a changelog comparing the current branch with main, write it to docs/changelogs/<date>/CHANGELOG.md and update the index in docs/changelogs/README.md. Use when the user runs /gen-changelog or asks for a changelog or release notes for the current branch.
argument-hint: "[base-ref]"
---

# gen-changelog

Write a changelog for the work on the current branch that is not on `main`.

## 1. Collect the changes

From the repository root, run:

```bash
bash .claude/skills/gen-changelog/scripts/collect-changes.sh [base-ref]
```

Pass `base-ref` (a tag, branch or commit) only if the user gave one. The script
prints the date, branch, comparison range, commits and changed files.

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

## 3. Write `docs/changelogs/<date>/CHANGELOG.md`

`<date>` is the `date` value from the script (`YYYY-MM-DD`).

```markdown
# Changelog — <date>

## <branch>

`<base short sha>..<head short sha>` · compared with <base description> · <n> commits

<One or two sentences: what this set of changes does.>

### Breaking changes
### Added
### Changed
### Fixed
### Removed
### Security
### Upgrade notes
```

- Include only the headings that have entries.
- Write for people who use or deploy the app. Say what is different for them,
  not which functions were edited. Put internal work (refactors, tooling, docs)
  under **Changed** in brief, or leave it out if nobody would notice.
- One line per entry, starting with the area: `**Statements:** ...`
- **Upgrade notes** lists what someone must do after pulling: database schema
  changes (`drizzle-kit push`, SQLite), new or renamed environment variables,
  new dependencies, changed build or Docker steps. Check the files the script
  flags under `review for upgrade notes`.
- State only what the diff shows. Never copy secrets, personal data or email
  addresses into the changelog.

If the file already exists:

- Same branch already has a `## <branch>` section: replace that section.
- Otherwise: append a new section. Leave other sections as they are.

## 4. Update `docs/changelogs/README.md`

Create it if it is missing:

```markdown
# Changelogs

| Date | Branch | Summary |
| --- | --- | --- |
```

Add one row per date and branch, newest date first:

```markdown
| [<date>](./<date>/CHANGELOG.md) | `<branch>` | <summary, one line> |
```

If a row with the same date and branch exists, update it instead of adding one.
Do not remove or rewrite other rows.

## 5. Report

Tell the user the comparison range used, the files written, and anything left
out (such as uncommitted changes). Do not commit unless asked.
