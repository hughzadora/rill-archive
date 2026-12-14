set dotenv-load := false
set shell := ["bash", "-euo", "pipefail", "-c"]
export TURBO_TELEMETRY_DISABLED := "1"
export SEMGREP_SEND_METRICS := "off"
export UV_PYTHON := `bun toolchain/version.ts python`
export UV_MANAGED_PYTHON := "1"
# Every path a recipe needs comes from src/layout.ts, so a workspace move edits
# one file. just evaluates these only when a recipe uses them.
compiler_bin := `bun src/layout.ts compiler_bin`
quality_bin := `bun src/layout.ts quality_bin`
plugin_dir := `bun src/layout.ts plugin_dir`
standard_dir := `bun src/layout.ts standard_dir`
project_input := `bun src/layout.ts project_input`

install: toolchain
    bun install --frozen-lockfile
    bash toolchain/tool.sh uv python install "$UV_PYTHON"

toolchain:
    test "$(uname -sm)" = 'Linux x86_64'
    test "$(bun --version)" = "$(<.bun-version)"
    jq -e --arg pin "bun@$(<.bun-version)" '.packageManager == $pin' package.json
    just --version | grep -Fx "just $(bun toolchain/version.ts just)"
    bash toolchain/tool.sh uv --version | cut -d ' ' -f1,2 | grep -Fx "uv $(bun toolchain/version.ts uv)"

pins: build
    bun toolchain/check-pins.ts

[positional-arguments]
commits base head:
    bun --bun run commitlint --from "$1" --to "$2" --verbose

check: toolchain workflow-lint build pins metadata-check lint shell secrets editorconfig format-check typecheck architecture deadcode markdown spelling toml python readme-check release-versions version-check test semgrep plugin-validate

[positional-arguments]
standard-pack destination: build
    bun pm --cwd "{{standard_dir}}" pack --ignore-scripts --filename "$(realpath -m "$1")"

readme-build:
    bun "{{compiler_bin}}" build --config "{{project_input}}"

readme-check:
    bun "{{compiler_bin}}" check --config "{{project_input}}"

# Behavioral evals use the host's own runner. They need a signed-in account and
# network access, so they are never part of check. The tool must name a model:
# the routing names this host serves are not the ones a plugin ships with.
evals model="claude-haiku-5-5":
    bun x --bun "@anthropic-ai/claude-code@$(bun toolchain/version.ts claude-code)" \
      plugin eval "{{plugin_dir}}" --runs 3 --threshold 1.0 --no-publish --trust-plugin \
      --model {{model}} --ablation none --allow-tools Read Write Glob Grep

# Interactive pty smoke test for the Rill workflow. Needs a signed-in account,
# so it is never part of check. Pass a case name to run just that case.
[positional-arguments]
smoke case="":
    bash scripts/smoke-workflow.sh "{{case}}"

test: build
    #!/usr/bin/env bash
    set -euo pipefail
    bun test ./test ./scripts
    export PATH="$(bash toolchain/tool.sh dir oasdiff):$PATH" RILL_REQUIRE_OASDIFF=1
    oasdiff --version
    bash toolchain/tool.sh uv run --no-project --with "semgrep==$(bun toolchain/version.ts semgrep)" bun --bun run turbo run test

lint:
    bun --bun run oxlint -c .oxlintrc.json .

format-check:
    bun --bun run oxfmt --check -c oxfmt.json .

format:
    bun --bun run oxfmt -c oxfmt.json .

build:
    bun --bun run turbo run build

api:
    bun --bun run turbo run dev --filter=@rill/api

metadata-sync: build
    bun run sync:metadata

metadata-check: build
    bun run check:metadata

typecheck: build
    bun --bun run tsrs --noEmit
    bun --bun run turbo run typecheck

architecture:
    bun --bun run depcruise --validate .dependency-cruiser.cjs .

deadcode:
    bun --bun run knip

release-versions:
    bun scripts/check-release-versions.ts

version-check:
    bash scripts/version-check.sh

workflow-lint:
    bash toolchain/tool.sh actionlint

workflow-prerun: workflow-lint
    bash scripts/prerun.sh

version:
    bash scripts/version.sh

# Advance the release patch in the plugin manifest and refresh every mirror.
version-bump: build
    bun run bump:version
    bun run sync:metadata
    bun install
    just readme-build

[positional-arguments]
release-preview commit destination:
    bun scripts/package-release.ts "$1" "$2" --preview

[positional-arguments]
release-package commit destination:
    bun scripts/package-release.ts "$1" "$2"

tidy:
    bun scripts/tidy-repository.ts

# The Python-distributed tools run through uv, which pins the version without a
# local install. The release-binary tools go through toolchain/tool.sh.
markdown:
    bash toolchain/tool.sh uv tool run --from "rumdl==$(bun toolchain/version.ts rumdl)" rumdl check .

spelling:
    bash toolchain/tool.sh uv tool run --from "typos==$(bun toolchain/version.ts typos)" typos --hidden --exclude .git --exclude node_modules .

toml:
    git ls-files -z --cached --others --exclude-standard -- '*.toml' | xargs -0 bash toolchain/tool.sh uv tool run --from "tombi==$(bun toolchain/version.ts tombi)" tombi lint --offline --

python:
    git ls-files -z --cached --others --exclude-standard -- '*.py' '*.pyi' '*.pyw' '*.ipynb' | xargs -0 -r bash toolchain/tool.sh uv tool run --from "ruff==$(bun toolchain/version.ts ruff)" ruff check --

semgrep: semgrep-custom semgrep-public

secrets: secrets-gitleaks

[positional-arguments]
secrets-gitleaks:
    bash toolchain/tool.sh gitleaks git --redact --exit-code 1 --verbose .
    bash toolchain/tool.sh gitleaks dir --redact --exit-code 1 --verbose .

editorconfig:
    #!/usr/bin/env bash
    set -euo pipefail
    test -f .editorconfig || { echo "editorconfig: .editorconfig is mandatory" >&2; exit 1; }
    bash toolchain/tool.sh editorconfig-checker

shell:
    #!/usr/bin/env bash
    set -euo pipefail
    temp="$(mktemp -d)"; trap 'rm -rf "$temp"' EXIT
    git ls-files -z --cached --others --exclude-standard -- '*.sh' '*.bash' > "$temp/scripts.list"
    mapfile -d '' scripts < "$temp/scripts.list"
    if [ "${#scripts[@]}" -eq 0 ]; then
      echo "shellcheck: no shell scripts to check"
    else
      bash toolchain/tool.sh shellcheck --severity=style "${scripts[@]}"
    fi

semgrep-custom:
    bash toolchain/tool.sh uv run --no-project --with "semgrep==$(bun toolchain/version.ts semgrep)" bun "{{quality_bin}}" rules --root . --exclude "{{plugin_dir}}/skills/brainstorming"

# 这三个 Pro 规则在 CE 上只返回内部错误，不能执行；保留全部社区规则。
semgrep-public:
    bash toolchain/tool.sh uv tool run --from "semgrep==$(bun toolchain/version.ts semgrep)" semgrep scan \
      --config p/default --metrics=off --disable-version-check --error --strict --jobs 1 \
      --exclude-rule javascript.crypto-js.cryptojs-weak-algorithm.cryptojs-weak-algorithm \
      --exclude-rule javascript.express.web.cors-default-config-express.cors-default-config-express \
      --exclude-rule javascript.koa.web.cors-default-config-koa.cors-default-config-koa \
      --json . | jq -e 'if .results == [] and .errors == [] and .skipped_rules == [] and (.paths.scanned | type == "array" and length > 0) then (.paths.scanned | length) else error({results,errors,skipped_rules}|tostring) end'

plugin-validate:
    bun x --bun "@anthropic-ai/claude-code@$(bun toolchain/version.ts claude-code)" plugin validate . --strict
    bun x --bun "@anthropic-ai/claude-code@$(bun toolchain/version.ts claude-code)" plugin validate "{{plugin_dir}}" --strict
