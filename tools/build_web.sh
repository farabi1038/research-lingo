#!/usr/bin/env bash
# Copy just the app's web files into a folder (used for GitHub Pages and the iPhone app).
#   tools/build_web.sh _site
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${1:?usage: build_web.sh <output-dir>}"
rm -rf "$OUT" && mkdir -p "$OUT"
cp "$ROOT"/index.html "$ROOT"/styles.css "$ROOT"/manifest.webmanifest "$ROOT"/sw.js "$OUT"/
cp -R "$ROOT"/js "$ROOT"/data "$ROOT"/icons "$OUT"/
# Stamp a build id so phones notice every deploy (new service worker -> app reloads itself once).
BUILD="${GITHUB_SHA:-$(git -C "$ROOT" rev-parse --short HEAD 2>/dev/null || date +%s)}"
BUILD="${BUILD:0:7}"
sed -i.bak "s/const VERSION = \"\(research-lingo-v[0-9]*\)\"/const VERSION = \"\1-$BUILD\"/" "$OUT/sw.js"
sed -i.bak "s/const APP_VERSION = \"dev\"/const APP_VERSION = \"$BUILD\"/" "$OUT/js/app.js"
rm -f "$OUT/sw.js.bak" "$OUT/js/app.js.bak"
