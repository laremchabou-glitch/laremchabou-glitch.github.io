#!/usr/bin/env bash
# Build the app and publish it on GitHub Pages (branch main = built site; this branch = sources).
set -euo pipefail
cd "$(dirname "$0")/.."
npm run build
OUT=$(mktemp -d)
cp -r dist/. "$OUT"/ && touch "$OUT/.nojekyll"
cd "$OUT"
git init -q -b main
git -c user.name=laremchabou-glitch -c user.email=laremchabou-glitch@users.noreply.github.com add -A
git -c user.name=laremchabou-glitch -c user.email=laremchabou-glitch@users.noreply.github.com commit -qm "AM Operations — build $(date -u +%Y-%m-%dT%H:%MZ)"
git push -q -f https://github.com/laremchabou-glitch/laremchabou-glitch.github.io.git main
echo "Published: https://laremchabou-glitch.github.io/"
