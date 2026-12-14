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
# The release number is declared once, in the plugin manifest. GitVersion reads
# it as next-version, and only in the disposable copy it calculates in.
base=$(git -C "$source" show "$commit:plugin.json" |
  bun -e 'console.log(JSON.parse(await Bun.stdin.text()).version)')
if [[ ! $base =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]]; then
  printf 'The plugin manifest must declare a release version, got %s\n' "$base" >&2
  exit 1
fi
tagged=false
if [[ ${GITHUB_REF:-} != refs/tags/* ]] &&
  grep -Eq '^v[0-9]+\.[0-9]+\.[0-9]+$' <<<"$(git -C "$source" tag --points-at "$commit")"; then
  # A tagged commit still yields a development build outside a tag event.
  tagged=true
fi
bun -e 'const file = Bun.file(process.argv[1]);
  const config = Bun.YAML.parse(await file.text());
  config["next-version"] = process.argv[3];
  if (process.argv[4] === "tagged")
    config.branches[process.argv[2]]["prevent-increment"] = { "when-current-commit-tagged": false };
  await Bun.write(file, JSON.stringify(config));' "$source/GitVersion.yml" "$branch" "$base" "$tagged"
version=$(env -u GITHUB_ACTIONS bash toolchain/tool.sh gitversion "$source" /nonormalize /nofetch /showvariable SemVer)
if [[ $version =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]]; then
  # Only an Owner-pushed stable tag on the trunk can carry a stable version.
  [[ ${GITHUB_REF:-} == "refs/tags/v$version" && ${GITHUB_EVENT_NAME:-} == push ]]
  [[ $(git rev-parse "refs/tags/v$version^{commit}") == "$commit" ]]
  git merge-base --is-ancestor "$commit" refs/remotes/origin/main
  # A stable release names the version the manifest declares.
  if [[ $version != "$base" ]]; then
    printf 'The tag names %s, the manifest declares %s\n' "$version" "$base" >&2
    exit 1
  fi
elif [[ ! $version =~ ^[0-9]+\.[0-9]+\.[0-9]+-dev\.[0-9]+$ ]] ||
  [[ ${GITHUB_REF:-} == refs/tags/* && ${GITHUB_REF:-} != "refs/tags/v$version" ]]; then
  printf 'Unexpected GitVersion result %s for %s\n' "$version" "${GITHUB_REF:-local}" >&2
  exit 1
fi
printf '%s\n' "$version"
