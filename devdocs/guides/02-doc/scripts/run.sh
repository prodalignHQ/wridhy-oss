#!/bin/sh
# run.sh all              screenshot every manual page
# run.sh <page>...        screenshot just these pages
# run.sh stale            list pages whose screens changed since they were captured
# run.sh check            check the pages and their images agree
# KEEP_BUILD=1 skips rebuilding the web app (only if apps/web has not changed)
# STANDALONE_PORT=3100 captures the standalone pages there, if something of yours is on 3000
set -e
SRC=$(cd "$(dirname "$0")" && pwd)
export REPO=$(git -C "$SRC" rev-parse --show-toplevel)
export WORK=${MANUAL_WORK:-/tmp/wridhy-manual}
DB=wridhy_docs
# A database of its own: capturing drops and recreates it, and never touches yours
export STANDALONE_PORT=${STANDALONE_PORT:-3000}
export DB_TYPE=postgresql
export DATABASE_URL=postgres://momoney:momoney_dev@localhost:5432/$DB

case "$1" in
stale | check) exec node "$SRC/manual.mjs" "$1" ;;
"") sed -n '2,6p' "$SRC/run.sh"; exit 0 ;;
esac

[ "$1" = all ] && set -- $(node "$SRC/manual.mjs" list)
for page in "$@"; do
  [ -f "$SRC/pages/$page.mjs" ] || { echo "No capture script for '$page' in $SRC/pages"; exit 1; }
done

# Pages with app: 'standalone' are captured from the single-file app people download
standalone_pages=""
server_pages=""
for page in "$@"; do
  if grep -q "app: 'standalone'" "$SRC/pages/$page.mjs"; then standalone_pages="$standalone_pages $page"
  else server_pages="$server_pages $page"; fi
done

docker info >/dev/null 2>&1 || { echo "Start Docker first"; exit 1; }
ports=""
[ -z "$server_pages" ] || ports="3000 3001"
[ -z "$standalone_pages" ] || ports="$ports $STANDALONE_PORT"
for port in $ports; do
  ! lsof -nP -iTCP:$port -sTCP:LISTEN >/dev/null || { echo "Port $port is in use: stop what is on it first"; exit 1; }
done

find_pg() { docker ps --format '{{.Names}}' | grep -E '^(wridhy|momoney)_postgres$' | head -1; }
PG=${PG_CONTAINER:-$(find_pg)}
if [ -z "$PG" ]; then
  (cd "$REPO" && docker compose up -d postgres)
  PG=$(find_pg)
fi
export PG
tries=0
until docker exec "$PG" sh -c 'pg_isready -q -U "$POSTGRES_USER"'; do
  tries=$((tries + 1)); [ $tries -lt 60 ] || { echo "Postgres did not start"; exit 1; }; sleep 1
done

sql() { docker exec "$PG" sh -c "psql -q -v ON_ERROR_STOP=1 -U \"\$POSTGRES_USER\" -d postgres -c \"$1\"" >/dev/null; }
fresh() {
  sql "DROP DATABASE IF EXISTS $DB WITH (FORCE)"
  sql "CREATE DATABASE $DB"
  (cd "$REPO/packages/db" && pnpm exec drizzle-kit push --force >/dev/null)
}

mkdir -p "$WORK/pages"
cp "$SRC"/*.mjs "$WORK"/
# The Google stand-in and its sample statements come from the video recorder
mkdir -p "$WORK/gmail"
cp "$SRC"/../../01-video/scripts/gmail/* "$WORK/gmail"/
cp "$SRC"/pages/*.mjs "$WORK"/pages/
(
  cd "$WORK"
  [ -f package.json ] || npm init -y >/dev/null
  [ -d node_modules/playwright ] && [ -d node_modules/xlsx ] || npm i playwright xlsx@0.18.5
  npx playwright install chromium
  [ -d venv ] || python3 -m venv venv
  venv/bin/pip install -q pypdf
  node gmail/mkpdf.mjs
  venv/bin/python gmail/lock.py
)

build_standalone() {
  [ -n "$KEEP_BUILD" ] && [ -x "$WORK/standalone-src/dist/wridhy" ] && return
  command -v bun >/dev/null || { echo "Install Bun to capture the standalone app"; exit 1; }
  rm -rf "$WORK/standalone-src"; mkdir -p "$WORK/standalone-src"
  (cd "$REPO" && git ls-files -co --exclude-standard | grep -v -e '^docs/media/' -e '^apps/landing/' -e 'skills/' \
    | while IFS= read -r f; do if [ -e "$f" ]; then printf '%s\n' "$f"; fi; done \
    | rsync -a --files-from=- . "$WORK/standalone-src/")
  (cd "$WORK/standalone-src" && pnpm install >"$WORK/standalone.log" 2>&1 && pnpm run build:binary >>"$WORK/standalone.log" 2>&1) \
    || { echo "Standalone build failed: see $WORK/standalone.log"; exit 1; }
}
[ -z "$standalone_pages" ] || build_standalone

fresh
[ -n "$KEEP_BUILD" ] || [ -z "$server_pages" ] || (cd "$REPO" && NEXT_PUBLIC_API_URL=http://localhost:3001 pnpm --filter web build)

api=""
web=""
stop_servers() {
  # Only the servers started here: each is its own process group (set -m)
  for group in $api $web; do kill -- "-$group" 2>/dev/null || true; done
}
trap stop_servers EXIT
trap 'exit 130' INT TERM
start_servers() {
set -m
# Stand-in credentials, so the real ones in apps/api/.env are never used
(cd "$REPO/apps/api" && exec env PORT=3001 GOOGLE_CLIENT_ID=demo-client GOOGLE_CLIENT_SECRET=demo-secret \
  GOOGLE_REDIRECT_URI=http://localhost:3001/v1/gmail/callback EMAIL_PROVIDER=console \
  WRIDHY_LOCAL_MODE=false MOMONEY_LOCAL_MODE=false \
  node_modules/.bin/tsx --import "$WORK/gmail/mock-google.mjs" src/index.ts) >"$WORK/api.log" 2>&1 &
api=$!
(cd "$REPO/apps/web" && exec node_modules/.bin/next start -p 3000) >"$WORK/web.log" 2>&1 &
web=$!
set +m
tries=0
until curl -sf -o /dev/null http://localhost:3001/health && curl -sf -o /dev/null http://localhost:3000/login; do
  tries=$((tries + 1)); [ $tries -lt 60 ] || { echo "Servers did not start: see $WORK/api.log and $WORK/web.log"; exit 1; }; sleep 1
done
}

failed=""
for page in $standalone_pages; do
  # An empty home folder, so the app starts as it would the first time. No PATH: it opens no browser
  rm -rf "$WORK/home"; mkdir -p "$WORK/home"
  stop_servers; api=""; web=""
  set -m
  (cd "$WORK/home" && exec env -i HOME="$WORK/home" PATH=/nonexistent PORT=$STANDALONE_PORT "$WORK/standalone-src/dist/wridhy") >"$WORK/app.log" 2>&1 &
  api=$!
  set +m
  tries=0
  until curl -sf -o /dev/null http://localhost:$STANDALONE_PORT/health; do
    tries=$((tries + 1)); [ $tries -lt 60 ] || { echo "The app did not start: see $WORK/app.log"; exit 1; }; sleep 1
  done
  if (cd "$WORK" && node capture.mjs "$page"); then node "$SRC/manual.mjs" record "$page"; else failed="$failed $page"; fi
  stop_servers; api=""
done

for page in "$@"; do
  case " $standalone_pages " in *" $page "*) continue ;; esac
  [ -n "$api" ] || start_servers
  fresh
  if (cd "$WORK" && node capture.mjs "$page"); then
    node "$SRC/manual.mjs" record "$page"
  else
    failed="$failed $page"
  fi
done
node "$SRC/manual.mjs" check || true
[ -z "$failed" ] || { echo "Failed:$failed (screenshots: $WORK/fail-<page>.png)"; exit 1; }
