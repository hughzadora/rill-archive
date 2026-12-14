#!/usr/bin/env bash
set -euo pipefail
commit=${1:-$(git rev-parse HEAD)}
[[ $commit =~ ^[a-f0-9]{40}$ && $(git rev-parse --is-shallow-repository) == false ]]
# Keep build-server branch normalization and linked worktree metadata out of the calculation.
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
git clone -q --no-hardlinks --no-checkout . "$temp/source"
branch="test"
if [[ ${GITHUB_REF:-} == refs/heads/main || ${GITHUB_REF:-} == refs/tags/* || $(git branch --show-current) == main ]]; then
  branch=main
fi
git -C "$temp/source" checkout -q -B "$branch" "$commit"
if [[ ${GITHUB_REF:-} != refs/tags/* ]] && grep -Eq '^v[0-9]+\.[0-9]+\.[0-9]+$' <<<"$(git tag --points-at "$commit")"; then
  bun -e 'const file = Bun.file(process.argv[1]);
    const config = Bun.YAML.parse(await file.text());
    config.branches[process.argv[2]]["prevent-increment"] = {"when-current-commit-tagged": false};
    await Bun.write(file, JSON.stringify(config));' "$temp/source/GitVersion.yml" "$branch"
fi
version=$(env -u GITHUB_ACTIONS bash toolchain/run-tool.sh gitversion "$temp/source" /nonormalize /nofetch /showvariable SemVer)
if [[ $version =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]]; then
  [[ ${GITHUB_REF:-} == "refs/tags/v$version" && ${GITHUB_EVENT_NAME:-} == push ]]
  [[ $(git rev-parse "refs/tags/v$version^{commit}") == "$commit" ]]
  git merge-base --is-ancestor "$commit" refs/remotes/origin/main
elif [[ ! $version =~ ^[0-9]+\.[0-9]+\.[0-9]+-dev\.[0-9]+$ ]] ||
  [[ ${GITHUB_REF:-} == refs/tags/* && ${GITHUB_REF:-} != "refs/tags/v$version" ]]; then
  printf 'Unexpected GitVersion result %s for %s\n' "$version" "${GITHUB_REF:-local}" >&2
  exit 1
fi
printf '%s\n' "$version"
