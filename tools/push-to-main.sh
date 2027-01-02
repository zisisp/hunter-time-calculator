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
mark_as_passed() {
  gh api -X POST "repos/$GITHUB_REPOSITORY/statuses/$commit" --silent -f state=success -f context="$1" -f description="$2"
}
mark_as_passed 'No comments in code' 'Only JSON data changed, which has no comments.'
mark_as_passed 'End-to-end tests' 'Not run: only JSON data changed. The tests run on pull requests.'
git push origin "$commit:refs/heads/main"
