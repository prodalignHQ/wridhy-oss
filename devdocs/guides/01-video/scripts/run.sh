#!/bin/sh
# run.sh setup          install tools and build the fixture files
# run.sh <clip>...      re-seed, log in and record each clip
# run.sh all            record every clip
set -e
SRC=$(cd "$(dirname "$0")" && pwd)
export REPO=$(git -C "$SRC" rev-parse --show-toplevel)
# Frames, cookies and dependencies stay out of the repo
WORK=${VIDEO_WORK:-/tmp/wridhy-video}

mkdir -p "$WORK"
cp -R "$SRC"/. "$WORK"/
cd "$WORK"

if [ "$1" = setup ]; then
  [ -f package.json ] || npm init -y >/dev/null
  npm i playwright xlsx@0.18.5
  npx playwright install chromium
  [ -d venv ] || python3 -m venv venv
  venv/bin/pip install -q pypdf
  node mkxlsx.mjs
  node gmail/mkpdf.mjs
  venv/bin/python gmail/lock.py
  echo "Ready in $WORK"
  exit 0
fi

[ "$1" = all ] && set -- $(node clips.mjs)
failed=""
for clip in "$@"; do
  (cd "$REPO" && pnpm run db:seed-demo >/dev/null 2>&1) || { echo "Seeding failed"; exit 1; }
  node login.mjs
  node clips.mjs "$clip" || failed="$failed $clip"
done
[ -z "$failed" ] || { echo "Failed:$failed (screenshots: $WORK/fail-<clip>.png)"; exit 1; }
