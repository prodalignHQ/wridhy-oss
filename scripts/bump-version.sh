#!/usr/bin/env bash
# Set the version in the root package.json and every workspace package.json.
# Usage: scripts/bump-version.sh <version>   (e.g. 1.3.0, no leading "v")
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

version=${1:-}
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+([-.][0-9A-Za-z.]+)?$ ]] ||
  { echo "usage: $0 <version>   e.g. 1.3.0" >&2; exit 1; }

for f in package.json apps/*/package.json packages/*/package.json; do
  # Only the first "version" line, which is the package's own.
  V="$version" perl -0pi -e 's/^(  "version":\s*")[^"]*(")/$1$ENV{V}$2/m' "$f"
  echo "$f -> $version"
done
