#!/usr/bin/env bash
# Print what has changed since the previous release tag, for the version in package.json.
# Usage: collect-changes.sh [base-ref]
set -euo pipefail

cd "$(git rev-parse --show-toplevel)"

exists() { git rev-parse --verify --quiet "$1^{commit}" >/dev/null; }
ahead() { [ "$(git rev-list --count "$1..HEAD")" -gt 0 ]; }

branch=$(git rev-parse --abbrev-ref HEAD)

# The version being worked on is the root package.json version.
version=$(sed -n 's/^  "version": *"\([^"]*\)".*/\1/p' package.json | head -1)
[ -n "$version" ] || { echo "error: no version in root package.json" >&2; exit 1; }

base=""
why=""
if [ $# -gt 0 ] && [ -n "$1" ]; then
  exists "$1" || { echo "error: unknown base ref: $1" >&2; exit 1; }
  base=$1
  why="$1 (given by user)"
else
  # Previous release: the newest tag reachable from HEAD, other than this version's own tag.
  base=$(git describe --tags --abbrev=0 --exclude "v$version" HEAD 2>/dev/null) ||
    { echo "error: no earlier tag found; pass a base ref" >&2; exit 1; }
  why="tag $base (previous release)"
fi

from=$(git merge-base "$base" HEAD) ||
  { echo "error: no common history with $base" >&2; exit 1; }
count=$(git rev-list --count --no-merges "$from..HEAD")

if git rev-parse --verify --quiet "v$version^{commit}" >/dev/null; then
  echo "warning: tag v$version already exists; the version in package.json may need a bump"
fi
echo "version: $version"
echo "date: $(date +%F)"
echo "branch: $branch"
echo "compared with: $why"
echo "range: $(git rev-parse --short "$from")..$(git rev-parse --short HEAD)"
echo "commits: $count"

dirty=$(git status --short)
if [ -n "$dirty" ]; then
  printf '\n## uncommitted (not part of the changelog)\n%s\n' "$dirty"
fi

if git diff --quiet "$from" HEAD; then
  printf '\nNOTHING_TO_LOG\n'
  exit 0
fi

printf '\n## commits\n'
git log --no-merges --reverse --format='- %h %s%n%w(0,4,4)%-b' "$from..HEAD"

printf '\n## changed files\n'
git diff --stat=120 "$from" HEAD -- . ':(exclude)pnpm-lock.yaml' ':(exclude)package-lock.json'

printf '\n## review for upgrade notes\n'
git diff --name-status "$from" HEAD -- \
  '*schema*.ts' '*sqlite-init.ts' '*drizzle*' '*.env*' '*package.json' \
  '*Dockerfile' '*docker-compose*' 'build.sh' 'turbo.json'
