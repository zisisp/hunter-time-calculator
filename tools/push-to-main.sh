#!/usr/bin/env bash
set -euo pipefail

waiting=refs/heads/data-update-$GITHUB_RUN_ID
commit=$(git rev-parse HEAD)

if git diff --name-only origin/main "$commit" | grep -v '^data/.*\.json$'; then
  echo 'Only data files may go to main without a pull request.'
  exit 1
fi

git push --force origin "$commit:$waiting"
trap 'git push --quiet origin --delete "$waiting" || true' EXIT
gh api -X POST "repos/$GITHUB_REPOSITORY/statuses/$commit" --silent \
  -f state=success -f context='No comments in code' -f description='Only JSON data changed, which has no comments.'
git push origin "$commit:refs/heads/main"
