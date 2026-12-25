#!/usr/bin/env bash
# Keeps one open issue for as long as the offer update fails. Used by .github/workflows/update-offers.yml.
# Needs: RESULT (success, failure or cancelled), RUN_URL, LOG, GITHUB_REPOSITORY, GITHUB_REF_NAME, GH_TOKEN.
set -euo pipefail

LABEL=offers-script
open=$(gh issue list --repo "$GITHUB_REPOSITORY" --label "$LABEL" --state open --author 'app/github-actions' --json number --jq '.[0].number // empty')

if [ "$RESULT" = success ]; then
  # A run from a fix that is not merged yet does not close it: the script on main is still broken.
  if [ -n "$open" ] && [ "$GITHUB_REF_NAME" = main ]; then
    gh issue close "$open" --repo "$GITHUB_REPOSITORY" --comment "The offer update works again: $RUN_URL"
  fi
  exit 0
fi

reason=$(grep -m1 -E '^(Offers NOT updated|Check):' "$LOG" 2>/dev/null || true)
body=$(mktemp)
{
  echo "The daily offer update did not publish anything on $(date -u +%F). The site still shows the last good prices."
  echo
  echo "Reason: \`${reason:-no message from the script, see the log}\`"
  echo
  echo "Run: $RUN_URL (branch \`$GITHUB_REF_NAME\`)"
  echo
  echo 'Last lines of the output:'
  echo
  echo '~~~~~~text'
  tail -n 60 "$LOG" 2>/dev/null | cut -c1-500 || true
  echo '~~~~~~'
} > "$body"

if [ -n "$open" ]; then
  gh issue comment "$open" --repo "$GITHUB_REPOSITORY" --body-file "$body"
else
  gh label create "$LABEL" --repo "$GITHUB_REPOSITORY" --color B60205 --description 'Opened by the daily offer update when it fails' --force
  title="Offer update failed: ${reason#*: }"
  [ -n "$reason" ] || title='Offer update failed'
  gh issue create --repo "$GITHUB_REPOSITORY" --title "${title:0:120}" --label bug --label "$LABEL" --body-file "$body"
fi
