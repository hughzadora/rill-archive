#!/usr/bin/env bash
set -euo pipefail
# Git exports these for hooks; they would redirect the clone commands below at
# the caller's repository instead of the temporary one.
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_PREFIX
base=$(git rev-parse origin/test)
head=$(git rev-parse HEAD)
branch=$(git branch --show-current)
if [[ -n $(git status --porcelain) ]]; then
  printf 'Commit changes before the PR prerun.\n' >&2
  exit 1
fi
if [[ $head == "$base" ]]; then
  printf 'The prerun simulates a pull request; run it on a branch ahead of origin/test.\n' >&2
  exit 1
fi

# The verification job runs in a container that inherits this host's PATH, so
# the pinned tools have to be the ones on it. Check them here to fail with the
# reason in one line instead of inside the job. uv is not checked: every recipe
# reaches it through toolchain/tool.sh, which fetches the pinned archive.
require_tool() {
  local tool=$1 expected=$2 reported
  reported=$("$tool" --version 2>/dev/null | head -1) || true
  if [[ $reported != *"$expected"* ]]; then
    printf 'The prerun needs %s %s on PATH; found %s.\n' "$tool" "$expected" "${reported:-none}" >&2
    exit 1
  fi
}
require_tool bun "$(<.bun-version)"
require_tool just "$(bun toolchain/version.ts just)"
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
git clone -q --no-hardlinks . "$temp/repo"
git -C "$temp/repo" remote set-url origin "$(git remote get-url origin)"
git -C "$temp/repo" checkout -q -B test "$base"
git -C "$temp/repo" -c user.name=act -c user.email=act@example.invalid merge --no-ff --no-edit "$head"
merge=$(git -C "$temp/repo" rev-parse HEAD)
jq -n --arg base "$base" --arg head "$merge" --arg branch "$branch" \
  '{action:"synchronize",number:1,pull_request:{number:1,base:{ref:"test",sha:$base},head:{ref:$branch,sha:$head}}}' > "$temp/event.json"
bash toolchain/tool.sh act pull_request -C "$temp/repo" -W .github/workflows/ci.yml \
  -j verify -e "$temp/event.json" -P ubuntu-latest=-self-hosted \
  --container-daemon-socket=- --secret-file /dev/null --env-file /dev/null
