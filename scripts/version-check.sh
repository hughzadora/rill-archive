#!/usr/bin/env bash
set -euo pipefail
# Verify the version authority in disposable copies. The project tags stay untouched.
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
commit=$(git rev-parse HEAD)
version=$(bash scripts/version.sh "$commit")
if [[ ! $version =~ ^[0-9]+\.[0-9]+\.[0-9]+-dev\.[0-9]+$ ]]; then
  printf 'Expected a development version, got %s\n' "$version" >&2
  exit 1
fi
# A stable tag on a fresh history must produce the stable version.
git init -q -b main "$temp/stable"
cp GitVersion.yml "$temp/stable/GitVersion.yml"
git -C "$temp/stable" add GitVersion.yml
git -C "$temp/stable" -c user.name=check -c user.email=check@example.invalid commit -q -m init
git -C "$temp/stable" tag v0.1.0
stable=$(env -u GITHUB_ACTIONS bash toolchain/run-tool.sh gitversion "$temp/stable" /nonormalize /nofetch /showvariable SemVer)
if [[ $stable != 0.1.0 ]]; then
  printf 'Expected 0.1.0 for the stable tag, got %s\n' "$stable" >&2
  exit 1
fi
# The next development build after that tag advances the patch target.
git -C "$temp/stable" -c user.name=check -c user.email=check@example.invalid commit -q --allow-empty -m next
next=$(env -u GITHUB_ACTIONS bash toolchain/run-tool.sh gitversion "$temp/stable" /nonormalize /nofetch /showvariable SemVer)
if [[ ! $next =~ ^0\.1\.1-dev\.[0-9]+$ ]]; then
  printf 'Expected a 0.1.1 development version, got %s\n' "$next" >&2
  exit 1
fi
printf 'Version authority verified: %s\n' "$version"
