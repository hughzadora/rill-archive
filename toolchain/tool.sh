#!/usr/bin/env bash
# Run a pinned binary tool.
#
# The tool is taken from PATH when it is already installed; otherwise the pinned
# release archive is downloaded once into a checksum-keyed cache. Either way the
# version comes from toolchain/versions.json or the quality pin file, so no
# recipe repeats a URL, a checksum or an extraction step.
#
#   toolchain/tool.sh <tool> [args...]     run the tool
#   toolchain/tool.sh dir <tool>           print the directory holding the tool
set -euo pipefail

tool=${1:?usage: tool.sh <tool> [args...] | tool.sh dir <tool>}
shift
if [[ $tool == dir ]]; then
  tool=${1:?usage: tool.sh dir <tool>}
  shift
  mode=dir
else
  mode=run
fi

version=$(bun toolchain/version.ts "$tool")
checksum=$(bun toolchain/version.ts "$tool-linux-amd64-sha256")

# A PATH binary is used only when its own version output names the pinned
# version. GitVersion is excluded: its version command needs the globalization
# workaround, so the pinned archive is always used.
if [[ $mode == run && $tool != gitversion ]] && command -v "$tool" >/dev/null; then
  reported=$("$tool" --version 2>/dev/null || true)
  if [[ $reported =~ (^|[^0-9.])$version([^0-9.]|$) ]]; then
    exec "$tool" "$@"
  fi
fi

case "$tool" in
  act) asset="nektos/act/releases/download/v$version/act_Linux_x86_64.tar.gz" ;;
  actionlint) asset="rhysd/actionlint/releases/download/v$version/actionlint_${version}_linux_amd64.tar.gz" ;;
  editorconfig-checker)
    asset="editorconfig-checker/editorconfig-checker/releases/download/v$version/editorconfig-checker-linux-amd64.tar.gz" ;;
  gitversion)
    asset="GitTools/GitVersion/releases/download/$version/gitversion-linux-x64-$version.tar.gz"
    export DOTNET_SYSTEM_GLOBALIZATION_INVARIANT=1 ;;
  gitleaks) asset="gitleaks/gitleaks/releases/download/v$version/gitleaks_${version}_linux_x64.tar.gz" ;;
  oasdiff) asset="oasdiff/oasdiff/releases/download/v$version/oasdiff_${version}_linux_amd64.tar.gz" ;;
  shellcheck) asset="koalaman/shellcheck/releases/download/v$version/shellcheck-v$version.linux.x86_64.tar.xz" ;;
  uv) asset="astral-sh/uv/releases/download/$version/uv-x86_64-unknown-linux-gnu.tar.gz" ;;
  *) printf 'No download for %s\n' "$tool" >&2; exit 2 ;;
esac

# actionlint lints the shell embedded in workflows and looks shellcheck up on
# PATH. A stale shim there must not decide which shellcheck runs.
if [[ $tool == actionlint ]]; then
  PATH="$(bash "$0" dir shellcheck):$PATH"
  export PATH
fi

cache="${XDG_CACHE_HOME:-$HOME/.cache}/rill-toolchain/$tool-$version-linux-amd64"
if [[ $(cat "$cache/.archive-sha256" 2>/dev/null) != "$checksum" ]]; then
  temp=$(mktemp -d)
  trap 'rm -rf "$temp"' EXIT
  curl -fsSL --retry 2 "https://github.com/$asset" -o "$temp/archive"
  printf '%s  %s\n' "$checksum" "$temp/archive" | sha256sum --check --strict --status
  rm -rf "$cache"
  mkdir -p "$cache"
  tar -xf "$temp/archive" -C "$cache" --strip-components=0
  # Archives that nest the binary keep a single executable at the top level.
  find "$cache" -mindepth 2 -type f -name "$tool" -exec mv -f {} "$cache/$tool" \;
  printf '%s\n' "$checksum" > "$cache/.archive-sha256"
fi

if [[ $mode == dir ]]; then
  printf '%s\n' "$cache"
else
  exec "$cache/$tool" "$@"
fi
