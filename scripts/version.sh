#!/usr/bin/env bash
set -euo pipefail
# Calculate the build version from the full history in a disposable copy.
commit=${1:-$(git rev-parse HEAD)}
[[ $commit =~ ^[a-f0-9]{40}$ && $(git rev-parse --is-shallow-repository) == false ]]
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
source="$temp/source"
git clone -q --no-hardlinks --no-checkout . "$source"
branch="test"
if [[ ${GITHUB_REF:-} == refs/heads/main || ${GITHUB_REF:-} == refs/tags/* || $(git branch --show-current) == main ]]; then
  branch="main"
fi
git -C "$source" checkout -q -B "$branch" "$commit"
git -C "$source" cat-file -e "$commit:GitVersion.yml"
# Tags from the retired versioning scheme must not seed the calculation. A tag
# counts only when its tree carries the GitVersion configuration; the project's
# own tags stay untouched.
while read -r tag; do
  if ! git -C "$source" cat-file -e "$tag:GitVersion.yml" 2>/dev/null; then
    git -C "$source" tag -d "$tag" >/dev/null
  fi
done < <(git -C "$source" tag)
if [[ ${GITHUB_REF:-} != refs/tags/* ]] &&
  grep -Eq '^v[0-9]+\.[0-9]+\.[0-9]+$' <<<"$(git -C "$source" tag --points-at "$commit")"; then
  # A tagged commit still yields a development build outside a tag event.
  bun -e 'const file = Bun.file(process.argv[1]);
    const config = Bun.YAML.parse(await file.text());
    config.branches[process.argv[2]]["prevent-increment"] = { "when-current-commit-tagged": false };
    await Bun.write(file, JSON.stringify(config));' "$source/GitVersion.yml" "$branch"
fi
version=$(env -u GITHUB_ACTIONS bash toolchain/run-tool.sh gitversion "$source" /nonormalize /nofetch /showvariable SemVer)
if [[ $version =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]]; then
  # Only an Owner-pushed stable tag on the trunk can carry a stable version.
  [[ ${GITHUB_REF:-} == "refs/tags/v$version" && ${GITHUB_EVENT_NAME:-} == push ]]
  [[ $(git rev-parse "refs/tags/v$version^{commit}") == "$commit" ]]
  git merge-base --is-ancestor "$commit" refs/remotes/origin/main
elif [[ ! $version =~ ^[0-9]+\.[0-9]+\.[0-9]+-dev\.[0-9]+$ ]] ||
  [[ ${GITHUB_REF:-} == refs/tags/* && ${GITHUB_REF:-} != "refs/tags/v$version" ]]; then
  printf 'Unexpected GitVersion result %s for %s\n' "$version" "${GITHUB_REF:-local}" >&2
  exit 1
fi
printf '%s\n' "$version"
