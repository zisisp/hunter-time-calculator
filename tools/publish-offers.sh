#!/usr/bin/env bash
# Commits the two offer files on top of main and pushes them. Used by .github/workflows/update-offers.yml.
# Nothing else of the current branch reaches main.
set -euo pipefail

new=$(mktemp -d)
for name in offers.json offers.previous.json; do
  if [ -f "data/$name" ]; then cp "data/$name" "$new/"; fi
done

git fetch origin main
git checkout --force --detach origin/main
cp "$new"/*.json data/
git add data/offers.json
if [ -f data/offers.previous.json ]; then git add data/offers.previous.json; fi
if git diff --cached --quiet; then echo 'Already up to date.'; exit 0; fi

git -c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
  commit --quiet -m "Update store offers, $(date -u +%F)"
git push origin HEAD:main
echo 'pushed=true' >> "$GITHUB_OUTPUT"
