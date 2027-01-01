#!/usr/bin/env bash
set -euo pipefail

for attempt in 1 2 3; do
  git fetch origin main
  git checkout --force --detach origin/main
  node tools/site-version.mjs "$@"
  git add data/site.json
  if git diff --cached --quiet; then echo 'Already up to date.'; exit 0; fi
  git -c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
    commit --quiet -m "Update site version, $(date -u +%F)"
  if bash tools/push-to-main.sh; then echo 'pushed=true' >> "$GITHUB_OUTPUT"; exit 0; fi
done
echo 'Could not push to main after three attempts.'
exit 1
