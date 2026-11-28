#!/usr/bin/env bash
# Copy just the app's web files into a folder (used for GitHub Pages and the iPhone app).
#   tools/build_web.sh _site
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${1:?usage: build_web.sh <output-dir>}"
rm -rf "$OUT" && mkdir -p "$OUT"
cp "$ROOT"/index.html "$ROOT"/styles.css "$ROOT"/manifest.webmanifest "$ROOT"/sw.js "$OUT"/
cp -R "$ROOT"/js "$ROOT"/data "$ROOT"/icons "$OUT"/
