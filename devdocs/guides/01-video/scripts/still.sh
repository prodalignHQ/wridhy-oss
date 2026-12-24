#!/bin/sh
# still.sh <video> <seconds> <name>: one frame as apps/landing/public/stills/<name>.webp
set -e
repo=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
mkdir -p "$repo/apps/landing/public/stills"
ffmpeg -y -loglevel error -ss "$2" -i "$1" -frames:v 1 -vf scale=1280:-2 -c:v libwebp -quality 82 \
  "$repo/apps/landing/public/stills/$3.webp"
