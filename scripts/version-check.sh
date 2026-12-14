#!/usr/bin/env bash
set -euo pipefail
# Verify the version authority on disposable copies. The project tags stay untouched.
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
commit=$(git rev-parse HEAD)
# The plugin manifest declares the release number; the build adds the counter.
base=$(git show "$commit:plugin.json" | bun -e 'console.log(JSON.parse(await Bun.stdin.text()).version)')
version=$(bash scripts/version.sh "$commit")
if [[ ${GITHUB_REF:-} == refs/tags/* ]]; then
  # A tag event must resolve to the tagged stable version.
  if [[ $version != "${GITHUB_REF#refs/tags/v}" ]]; then
    printf 'Expected %s for the tag event, got %s\n' "${GITHUB_REF#refs/tags/v}" "$version" >&2
    exit 1
  fi
else
  if [[ ! $version =~ ^[0-9]+\.[0-9]+\.[0-9]+-dev\.[0-9]+$ ]]; then
    printf 'Expected a development version, got %s\n' "$version" >&2
    exit 1
  fi
  # The development build must carry the declared release number.
  if [[ ${version%%-dev.*} != "$base" ]]; then
    printf 'Expected the %s release number, got %s\n' "$base" "$version" >&2
    exit 1
  fi
fi
# A stable tag on the trunk must resolve to the stable version under a tag event.
git clone -q --no-hardlinks . "$temp/release"
git -C "$temp/release" checkout -q -B main "$commit"
git -C "$temp/release" update-ref refs/remotes/origin/main "$commit"
git -C "$temp/release" tag "v$base" "$commit"
stable=$(cd "$temp/release" && GITHUB_REF="refs/tags/v$base" GITHUB_EVENT_NAME=push bash scripts/version.sh "$commit")
if [[ $stable != "$base" ]]; then
  printf 'Expected %s for the stable tag event, got %s\n' "$base" "$stable" >&2
  exit 1
fi
# The same tagged commit outside a tag event stays a development build.
development=$(cd "$temp/release" && bash scripts/version.sh "$commit")
if [[ ! $development =~ ^[0-9]+\.[0-9]+\.[0-9]+-dev\.[0-9]+$ ]]; then
  printf 'Expected a development version for the tagged commit, got %s\n' "$development" >&2
  exit 1
fi
# A stable tag must name the release number the manifest declares.
git clone -q --no-hardlinks . "$temp/other"
git -C "$temp/other" checkout -q -B main "$commit"
git -C "$temp/other" update-ref refs/remotes/origin/main "$commit"
git -C "$temp/other" tag v1.2.3 "$commit"
if (cd "$temp/other" && GITHUB_REF=refs/tags/v1.2.3 GITHUB_EVENT_NAME=push bash scripts/version.sh "$commit") >/dev/null 2>&1; then
  printf 'Expected the tag event to refuse v1.2.3, the manifest declares %s\n' "$base" >&2
  exit 1
fi
printf 'Version authority verified: %s\n' "$version"
