#!/usr/bin/env bash
set -euo pipefail

subject=$1
shift
new=$(mktemp -d)
push=$new/push-to-main.sh
cp tools/push-to-main.sh "$push"
names=()
for name in "$@"; do
  if [ -f "data/$name" ]; then cp "data/$name" "$new/"; names+=("$name"); fi
done

for attempt in 1 2 3; do
  git fetch origin main
  git checkout --force --detach origin/main
  for name in "${names[@]}"; do cp "$new/$name" data/; git add "data/$name"; done
  if git diff --cached --quiet; then echo 'Already up to date.'; exit 0; fi
  git -c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
    commit --quiet -m "$subject, $(date -u +%F)"
  if bash "$push"; then echo 'pushed=true' >> "$GITHUB_OUTPUT"; exit 0; fi
done
echo 'Could not push to main after three attempts.'
exit 1
