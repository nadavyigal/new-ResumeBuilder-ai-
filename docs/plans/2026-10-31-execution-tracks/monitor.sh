#!/bin/bash
# Read-only snapshot of every track: state file, working tree, PR head.
D=/Users/nadavyigal/Developer
while IFS='|' read -r id tool dir repo pr; do
  [ -d "$dir" ] || { printf '%s  %-11s not started\n' "$id" "$tool"; continue; }
  branch=$(git -C "$dir" branch --show-current)
  head=$(git -C "$dir" rev-parse --short=9 HEAD)
  dirty=$(git -C "$dir" status --porcelain | wc -l | tr -d ' ')
  ahead=$(git -C "$dir" rev-list --count '@{u}..' 2>/dev/null || echo '-')
  printf '%s  %-11s %s @ %s  changed=%s unpushed=%s\n' "$id" "$tool" "$branch" "$head" "$dirty" "$ahead"
  if [ -n "$pr" ]; then gh pr view "$pr" --repo "nadavyigal/$repo" --json headRefOid,isDraft,mergeStateStatus --jq '"    PR #'"$pr"' head \(.headRefOid[0:9]) draft=\(.isDraft) \(.mergeStateStatus)"' 2>/dev/null; fi
  if [ -f "$dir/.track-status.md" ]; then sed 's/^/    /' "$dir/.track-status.md"; else echo '    no status file yet'; fi
done <<LIST
T1|Claude Code|$D/resumebuilder-worktrees/ios-pricing-v2|ResumeBuilder-IOS-APP|226
T2|Codex|$D/resumebuilder-worktrees/ios-aso-screenshots-v3|ResumeBuilder-IOS-APP|225
T3|Claude Code|$D/vault-worktrees/2026-10-31-resumely-growth-pack||
T4|Codex|$D/runsmart-web-worktrees/2026-10-31-audits||
T5|Cursor|$D/vault-worktrees/2026-10-31-runsmart-marketing||
T6|Claude Code|$D/resumebuilder-worktrees/paddle-integration-2026-11|new-ResumeBuilder-ai-|
T7|Codex|$D/runsmart-ios-worktrees/2026-10-31-voice-tones||
LIST
