#!/usr/bin/env bash
# One command to refresh every paper list and publish:  ./update.sh
set -euo pipefail
cd "$(dirname "$0")"
git pull --rebase --quiet || true                        # pick up the weekly auto-updates first
python3 tools/fetch_own_papers.py || echo "⚠️  Couldn't refresh Our papers (offline?) — keeping the current list."
python3 tools/build_shared.py
xlsx=$(ls -t *.xlsx 2>/dev/null | head -1 || true)
if [ -n "$xlsx" ]; then python3 tools/import_xlsx.py "$xlsx" 2>/dev/null; fi
git add -A
if git diff --cached --quiet; then echo "✓ Nothing changed."; exit 0; fi
git commit -q -m "Update papers $(date +%F)"
git push -q && echo "✓ Pushed. The site updates in about a minute."
