#!/usr/bin/env bash
set -euo pipefail
: "${GH_TOKEN:?private issue access required}"
repo=694410194/mino-deploy
body="$RUNNER_TEMP/probe.txt"
test -s "$body"
[[ "$CHECK_OUTCOME" == success || "$CHECK_OUTCOME" == failure ]] || exit 2
issue=$(gh issue list --repo "$repo" --state open --label uptime --json number --jq '.[0].number // empty')
if [[ "$CHECK_OUTCOME" == failure ]]; then
  if [[ -n "$issue" ]]; then
    gh issue comment "$issue" --repo "$repo" --body-file "$body"
  else
    if [[ $(gh label list --repo "$repo" --search uptime --json name --jq 'any(.[]; .name == "uptime")') != true ]]; then
      gh label create uptime --repo "$repo" --color D73A4A --description 'Production uptime check failures'
    fi
    gh issue create --repo "$repo" --title '线上巡检失败' --label uptime --body-file "$body"
  fi
elif [[ -n "$issue" ]]; then
  gh issue close "$issue" --repo "$repo" --comment "已恢复

$(cat "$body")"
fi
