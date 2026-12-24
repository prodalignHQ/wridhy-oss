#!/bin/sh
# run.sh all              re-record from scratch: build, start the servers, record, render
# run.sh setup            install tools, build fixtures, create the video database
# run.sh record [id]      record every chapter, or carry on from chapter <id>
# run.sh render           compose the video from what was recorded
# OUT=/some/file.mp4 writes there instead of ../uploads/walkthrough.mp4.
# `record` needs both servers running (see README.md); `all` starts them itself.
set -e
SRC=$(cd "$(dirname "$0")" && pwd)
export REPO=$(git -C "$SRC" rev-parse --show-toplevel)
export WORK=${VIDEO_WORK:-/tmp/wridhy-walkthrough}
export API_LOG=${API_LOG:-$WORK/api.log}
OUT=${OUT:-$REPO/devdocs/guides/01-video/uploads/walkthrough.mp4}
mkdir -p "$(dirname "$OUT")"
case "$OUT" in /*) ;; *) OUT=$PWD/$OUT ;; esac
DB=wridhy_video
# A database of its own: recording creates and drops it, and never touches yours
export DATABASE_URL=postgres://momoney:momoney_dev@localhost:5432/$DB

# The Postgres container from docker-compose, under its current or older name
find_pg() { docker ps --format '{{.Names}}' 2>/dev/null | grep -E '^(wridhy|momoney)_postgres$' | head -1; }
PG=${PG_CONTAINER:-$(find_pg)}

mkdir -p "$WORK/gmail"
cp "$SRC"/*.mjs "$SRC"/*.py "$SRC"/theme.json "$WORK"/
cp "$SRC"/../scripts/gmail/* "$WORK"/gmail/
cp "$SRC"/../scripts/login.mjs "$WORK"/
cd "$WORK"

sql() { docker exec "$PG" sh -c "psql -q -v ON_ERROR_STOP=1 -U \"\$POSTGRES_USER\" -d postgres -c \"$1\"" >/dev/null; }
# Replace database $1 with a copy of database $2
copy() {
  sql "DROP DATABASE IF EXISTS $1 WITH (FORCE)"
  sql "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='$2' AND pid <> pg_backend_pid()"
  sql "CREATE DATABASE $1 TEMPLATE $2"
}
fresh() {
  sql "DROP DATABASE IF EXISTS $DB WITH (FORCE)"
  sql "CREATE DATABASE $DB"
  (cd "$REPO/packages/db" && pnpm exec drizzle-kit push --force >/dev/null)
}

setup() {
  [ -f package.json ] || npm init -y >/dev/null
  npm i playwright xlsx@0.18.5
  npx playwright install chromium
  [ -d venv ] || python3 -m venv venv
  venv/bin/pip install -q pypdf Pillow
  node gmail/mkpdf.mjs
  node fixtures.mjs
  venv/bin/python gmail/lock.py
  fresh
  echo "Ready in $WORK"
}

record() {
  from=$1
  previous=""
  started=""
  [ -n "$from" ] || { started=yes; fresh; rm -f state.json; }
  for id in $(node story.mjs); do
    if [ "$id" = "$from" ]; then
      started=yes
      if [ -n "$previous" ]; then
        copy $DB "${DB}_after_$previous"
        cp "state-after-$previous.json" state.json
      else
        fresh
        rm -f state.json
      fi
    fi
    previous=$id
    [ -n "$started" ] || continue
    if [ "$id" = insights ]; then
      # A year of history: the demo seed replaces the household built so far
      (cd "$REPO" && pnpm run db:seed-demo >/dev/null 2>&1) || { echo "Seeding failed"; exit 1; }
      # No avatar, to match the account made in chapter 1
      docker exec "$PG" sh -c "psql -q -U \"\$POSTGRES_USER\" -d $DB -c \"UPDATE users SET image = NULL\"" >/dev/null
      rm -f state.json
      node login.mjs
    fi
    node story.mjs "$id" || { echo "Stopped at $id (screenshot: $WORK/fail-$id.png)"; exit 1; }
    cp state.json "state-after-$id.json"
    copy "${DB}_after_$id" $DB
  done
  [ -n "$started" ] || { echo "No chapter called $from"; exit 1; }
}

render() {
  node overlays.mjs $(node story.mjs)
  venv/bin/python render.py "$OUT" $(node story.mjs)
}

api=""
web=""
stop_servers() {
  # Each server is its own process group (set -m), so its children go with it
  for group in $api $web; do kill -- "-$group" 2>/dev/null || true; done
}

everything() {
  docker info >/dev/null 2>&1 || { echo "Start Docker first"; exit 1; }
  for port in 3000 3001; do
    ! lsof -nP -iTCP:$port -sTCP:LISTEN >/dev/null || { echo "Port $port is in use: stop what is on it first"; exit 1; }
  done
  [ "$(date +%Y-%m)" = 2026-12 ] || echo "Warning: the script's dates are for December 2026 (see README.md)"
  if [ -z "$PG" ]; then
    (cd "$REPO" && docker compose up -d postgres)
    PG=$(find_pg)
  fi
  tries=0
  until docker exec "$PG" sh -c 'pg_isready -q -U "$POSTGRES_USER"'; do
    tries=$((tries + 1)); [ $tries -lt 60 ] || { echo "Postgres did not start"; exit 1; }; sleep 1
  done

  (cd "$REPO" && pnpm install)
  setup
  # A production build of the app as it is now: no dev overlays, current colours
  (cd "$REPO" && NEXT_PUBLIC_API_URL=http://localhost:3001 pnpm --filter web build)

  trap stop_servers EXIT
  trap 'exit 130' INT TERM
  set -m
  # The API loads the Google stand-in, with fake credentials so real ones are never used
  (cd "$REPO/apps/api" && exec env PORT=3001 GOOGLE_CLIENT_ID=demo-client GOOGLE_CLIENT_SECRET=demo-secret \
    GOOGLE_REDIRECT_URI=http://localhost:3001/v1/gmail/callback EMAIL_PROVIDER=console \
    WRIDHY_LOCAL_MODE=false MOMONEY_LOCAL_MODE=false \
    node_modules/.bin/tsx --import "$WORK/gmail/mock-google.mjs" src/index.ts) >"$API_LOG" 2>&1 &
  api=$!
  (cd "$REPO/apps/web" && exec node_modules/.bin/next start -p 3000) >"$WORK/web.log" 2>&1 &
  web=$!
  set +m
  tries=0
  until curl -sf -o /dev/null http://localhost:3001/health && curl -sf -o /dev/null http://localhost:3000/login; do
    tries=$((tries + 1)); [ $tries -lt 60 ] || { echo "Servers did not start: see $API_LOG and $WORK/web.log"; exit 1; }; sleep 1
  done

  record ""
  render
}

case "$1" in
all) everything ;;
setup) setup ;;
record) record "$2" ;;
render) render ;;
*) sed -n '2,7p' "$SRC/run.sh" ;;
esac
