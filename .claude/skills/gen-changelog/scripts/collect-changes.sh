#!/usr/bin/env bash
# Print what the current branch adds on top of main.
# Usage: collect-changes.sh [base-ref]
set -euo pipefail

cd "$(git rev-parse --show-toplevel)"

exists() { git rev-parse --verify --quiet "$1^{commit}" >/dev/null; }
ahead() { [ "$(git rev-list --count "$1..HEAD")" -gt 0 ]; }

branch=$(git rev-parse --abbrev-ref HEAD)

# main: prefer the remote copy when the local one is only behind it.
main=""
exists main && main=main
if exists origin/main; then
  if [ -z "$main" ] || git merge-base --is-ancestor main origin/main; then
    main=origin/main
  fi
fi

base=""
why=""
if [ $# -gt 0 ] && [ -n "$1" ]; then
  exists "$1" || { echo "error: unknown base ref: $1" >&2; exit 1; }
  base=$1
  why="$1 (given by user)"
elif [ "$branch" != main ]; then
  [ -n "$main" ] || { echo "error: no main branch found" >&2; exit 1; }
  base=$main
  why=$main
elif exists origin/main && ahead origin/main; then
  base=origin/main
  why="origin/main (unpushed commits on main)"
else
  # On main with nothing unpushed: go back to the previous tag.
  base=$(git describe --tags --abbrev=0 HEAD^ 2>/dev/null) ||
    { echo "error: on main with no unpushed commits and no earlier tag" >&2; exit 1; }
  why="tag $base (on main, nothing unpushed)"
fi

from=$(git merge-base "$base" HEAD) ||
  { echo "error: no common history with $base" >&2; exit 1; }
count=$(git rev-list --count --no-merges "$from..HEAD")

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
