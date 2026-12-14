#!/usr/bin/env bash
set -euo pipefail
tool=$1
shift
version=$(bun toolchain/version.ts "$tool")
checksum=$(bun toolchain/version.ts "$tool-linux-amd64-sha256")
case "$tool" in
  gitversion)
    asset="GitTools/GitVersion/releases/download/$version/gitversion-linux-x64-$version.tar.gz"
    export DOTNET_SYSTEM_GLOBALIZATION_INVARIANT=1 ;;
  actionlint) asset="rhysd/actionlint/releases/download/v$version/actionlint_${version}_linux_amd64.tar.gz" ;;
  act) asset="nektos/act/releases/download/v$version/act_Linux_x86_64.tar.gz" ;;
  *) exit 2 ;;
esac
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
cache="${XDG_CACHE_HOME:-$HOME/.cache}/rill-toolchain/$tool-$version-linux-amd64"
if [[ $(cat "$cache/.archive-sha256" 2>/dev/null) != "$checksum" ]]; then
  curl -fsSL --retry 2 "https://github.com/$asset" -o "$temp/tool.tar.gz"
  printf '%s  %s\n' "$checksum" "$temp/tool.tar.gz" | sha256sum --check --strict --status
  rm -rf "$cache"
  mkdir -p "$cache"
  tar -xzf "$temp/tool.tar.gz" -C "$cache" "$tool"
  printf '%s\n' "$checksum" > "$cache/.archive-sha256"
fi
"$cache/$tool" "$@"
