#!/usr/bin/env bash
# Usage: publish-data.sh "<commit subject>" <file in data/> ...
# Commits these data files on top of main and pushes them. Used by .github/workflows/update-game-data.yml.
# Nothing else of the current branch reaches main. A file that does not exist is skipped.
set -euo pipefail

subject=$1
shift
new=$(mktemp -d)
names=()
for name in "$@"; do
  if [ -f "data/$name" ]; then cp "data/$name" "$new/"; names+=("$name"); fi
done

for attempt in 1 2 3; do # another workflow may push at the same moment
  git fetch origin main
  git checkout --force --detach origin/main
  for name in "${names[@]}"; do cp "$new/$name" data/; git add "data/$name"; done
  if git diff --cached --quiet; then echo 'Already up to date.'; exit 0; fi
  git -c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
    commit --quiet -m "$subject, $(date -u +%F)"
  if git push origin HEAD:main; then echo 'pushed=true' >> "$GITHUB_OUTPUT"; exit 0; fi
done
echo 'Could not push to main after three attempts.'
exit 1
