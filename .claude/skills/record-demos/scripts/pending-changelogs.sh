#!/usr/bin/env bash
# List changelog sections that the demo videos do not reflect yet.
set -euo pipefail

cd "$(git rev-parse --show-toplevel)"
state=devdocs/guides/01-video/state.txt

recorded=$(sed -n 's/^recorded_commit: *//p' "$state")
git rev-parse --verify --quiet "$recorded^{commit}" >/dev/null ||
  { echo "error: recorded_commit '$recorded' in $state is not a known commit" >&2; exit 1; }

echo "recorded_commit: $recorded"
echo "head: $(git rev-parse --short HEAD)"

covered=$(mktemp)
trap 'rm -f "$covered"' EXIT
pending="" elsewhere=""

for file in docs/changelogs/v*.md; do
  [ -f "$file" ] || continue
  # One "base head version" line per changelog (range line under "# v<version>")
  while read -r base head version; do
    entry="$file | $version | $base..$head"
    if ! git rev-parse --verify --quiet "$head^{commit}" >/dev/null ||
      ! git merge-base --is-ancestor "$head" HEAD; then
      elsewhere="$elsewhere$entry"$'\n'
    elif ! git merge-base --is-ancestor "$head" "$recorded"; then
      pending="$pending$entry"$'\n'
      git rev-list "$base..$head" >>"$covered"
    fi
  done < <(awk '
    /^# / { version = substr($0, 3); next }
    version != "" && /^`[0-9a-f]+\.\.[0-9a-f]+`/ {
      split($0, part, "`"); split(part[2], sha, "[.][.]")
      print sha[1], sha[2], version; exit
    }' "$file")
done

printf '\n## pending changelog sections\n%s' "${pending:-none$'\n'}"
if [ -n "$elsewhere" ]; then
  printf '\n## not in this checkout (cannot be recorded here)\n%s' "$elsewhere"
fi

printf '\n## app commits with no changelog\n'
missing=$(git rev-list --no-merges "$recorded..HEAD" -- apps packages |
  { grep -vxF -f "$covered" || true; })
if [ -n "$missing" ]; then
  echo "$missing" | while read -r sha; do git log -1 --format='%h %s' "$sha"; done
else
  echo none
fi

dirty=$(git status --short -- apps packages)
if [ -n "$dirty" ]; then
  printf '\n## uncommitted app changes\n%s\n' "$dirty"
fi
