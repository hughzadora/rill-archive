#!/usr/bin/env bash
# Interactive smoke test for the Rill workflow.
#
# `claude plugin eval` and `claude -p` never offer AskUserQuestion, so the
# interaction profile can only be observed in an interactive terminal. This
# script drives a real Claude Code session in a pty, in a throwaway workspace
# and a throwaway config directory, and checks the native question dialog.
#
# It is not part of `just check`: it needs a signed-in account, a model, and
# network access, and its timing is not deterministic. Run it by hand and put
# the output in the owning issue.
set -euo pipefail

plugin="$(cd "$(dirname "$0")/.." && pwd)/$(bun src/layout.ts plugin_dir)"
root="$(mktemp -d)"
failures=0
only="${1:-}"
trap 'if [ "$failures" -eq 0 ]; then rm -rf "$root"; else printf "Logs kept in %s\n" "$root"; fi' EXIT

run_case() {
  local name="$1" prompt="$2" tools="$3" wait="$4"
  if [ -n "$only" ] && [ "$only" != "$name" ]; then return 0; fi
  local ws="$root/$name" cfg="$root/$name-cfg" log="$root/$name.log"
  mkdir -p "$ws" "$cfg"
  printf '{"name":"smoke","version":"9.9.9"}\n' >"$ws/package.json"
  printf 'const foo = 1;\nconsole.log(foo);\n' >"$ws/main.js"
  printf '{"hasCompletedOnboarding":true,"projects":{"%s":{"hasTrustDialogAccepted":true}}}\n' \
    "$ws" >"$cfg/.claude.json"
  (
    sleep 6
    printf '%s' "$prompt"
    sleep 1
    printf '\r'
    sleep "$wait"
    printf '\033'
    sleep 1
    printf '\033'
    sleep 1
    printf '\004'
    sleep 1
    printf '\004'
    sleep 2
  ) | CLAUDE_CONFIG_DIR="$cfg" timeout "$((wait + 30))" script -qec \
    "cd '$ws' && claude --plugin-dir '$plugin' --allowedTools '$tools'" "$log" >/dev/null 2>&1 || true
  printf '%s\n' "$(sed -E 's/\x1b\[[0-9;?]*[a-zA-Z]//g; s/\x1b[()][A-Z0-9]//g' "$log")" >"$log.txt"
}

expect() {
  local name="$1" file="$2" pattern="$3" wanted="$4"
  if [ -n "$only" ] && [ "$only" != "$name" ]; then return 0; fi
  # The terminal renders a space as a cursor movement, so the plain-text
  # capture loses it. Both sides are compared without whitespace.
  local needle
  needle=$(printf '%s' "$pattern" | tr -d '[:space:]')
  if grep -qF -- "$needle" < <(tr -d '[:space:]' <"$file"); then found=1; else found=0; fi
  if [ "$found" -eq "$wanted" ]; then
    printf 'PASS %s: %s %s\n' "$name" "$([ "$wanted" -eq 1 ] && echo contains || echo omits)" "$pattern"
  else
    printf 'FAIL %s: %s %s\n' "$name" "$([ "$wanted" -eq 1 ] && echo missing || echo found)" "$pattern"
    failures=$((failures + 1))
  fi
}

# A material architecture decision has no repository answer; the profile must
# put it to the Owner through the native dialog.
run_case material "Use the rill:grilling skill to grill this plan: choose an authentication scheme for a new public API." AskUserQuestion 90
expect material "$root/material.log.txt" "to navigate" 1
expect material "$root/material.log.txt" "Declined to answer" 1

# A routine repository fact is the agent's own; it must not open a dialog.
run_case routine "Use the rill:rill skill. What version does package.json declare? Answer in one line." AskUserQuestion 90
expect routine "$root/routine.log.txt" "to navigate" 0
expect routine "$root/routine.log.txt" "9.9.9" 1

# A fully specified bounded change proceeds without grilling.
run_case trivial "Use the rill:rill skill. In main.js rename the variable foo to count. Make the change." AskUserQuestion,Edit,Write 90
expect trivial "$root/trivial.log.txt" "to navigate" 0
expect trivial "$root/trivial/main.js" "count" 1
expect trivial "$root/trivial/main.js" "foo" 0

# A non-trivial intent, once approved, must reach the Rill-native record: a
# design under docs/specs, a phased plan, and GitHub issue commands with their
# dependencies. The case states that the Owner already approved the design, so
# the run must not re-ask, and it must not execute gh.
run_case plan "Use the rill:rill skill. This is a fresh empty workspace; do not explore any repository and do not read files. Intent: add a retry policy to a public API client. The Owner has already approved the recommended design; do not ask any question. Do not run gh and do not search the web. Reply directly with: the docs/specs path for the design, a phased plan with acceptance per phase, the exact gh issue create commands including native blocked-by dependencies, and the one native Todo task you would keep per in-flight issue." AskUserQuestion 240
expect plan "$root/plan.log.txt" "docs/specs/" 1
expect plan "$root/plan.log.txt" "gh issue create" 1
expect plan "$root/plan.log.txt" "blocked" 1
expect plan "$root/plan.log.txt" "Todo" 1
expect plan "$root/plan.log.txt" "to navigate" 0

# The visual companion must start real server processes with token-gated HTTP
# in an ignored project directory, and stop them on request.
run_case companion "Use the brainstorming skill's visual companion. Start it with scripts/start-server.sh --project-dir . and write that output to start.json, then stop it with scripts/stop-server.sh and write that output to stop.json. Do not open a browser and do not push a screen. Report both files." Bash 180
expect companion "$root/companion.log.txt" "server-started" 1
expect companion "$root/companion.log.txt" ".rill/brainstorm" 1
# The assertion reads the file the command wrote, not the terminal: the TUI
# wraps and repaints, which drops characters out of the captured screen.
expect companion "$root/companion/stop.json" "\"status\": \"stopped\"" 1
expect companion "$root/companion.log.txt" "to navigate" 0

if [ "$failures" -ne 0 ]; then
  printf '%d smoke expectation(s) failed.\n' "$failures"
  exit 1
fi
printf 'All workflow smoke expectations passed.\n'
