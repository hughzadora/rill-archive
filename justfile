set dotenv-load := false
set shell := ["bash", "-euo", "pipefail", "-c"]
export TURBO_TELEMETRY_DISABLED := "1"
export SEMGREP_SEND_METRICS := "off"
export UV_PYTHON := `bun toolchain/version.ts python`
export UV_MANAGED_PYTHON := "1"

install: toolchain
    bun install --frozen-lockfile
    uv python install "$UV_PYTHON"

toolchain:
    test "$(uname -sm)" = 'Linux x86_64'
    test "$(bun --version)" = "$(<.bun-version)"
    jq -e --arg pin "bun@$(<.bun-version)" '.packageManager == $pin' package.json
    just --version | grep -Fx "just $(bun toolchain/version.ts just)"
    uv --version | cut -d ' ' -f1,2 | grep -Fx "uv $(bun toolchain/version.ts uv)"

pins: build
    bun toolchain/check-pins.ts

hooks-install:
    bun run hooks:install

[positional-arguments]
commits base head:
    bun --bun run commitlint --from "$1" --to "$2" --verbose

check: toolchain workflow-lint build pins metadata-check lint shell secrets editorconfig format-check typecheck architecture deadcode markdown spelling toml python readme-check release-versions version-check test semgrep plugin-validate

[positional-arguments]
standard-pack destination: build
    bun pm --cwd packages/standard pack --ignore-scripts --filename "$(realpath -m "$1")"

readme-build:
    bun packages/rill-compiler/bin/rill-compiler.ts build --config rill-compiler.json

readme-check:
    bun packages/rill-compiler/bin/rill-compiler.ts check --config rill-compiler.json

[positional-arguments]
eval input:
    bun evals/runner/run.ts "$1"

# Interactive pty smoke test for the Rill workflow. Needs a signed-in account,
# so it is never part of check. Pass a case name to run just that case.
[positional-arguments]
smoke case="":
    bash scripts/smoke-workflow.sh "{{case}}"

test: build
    #!/usr/bin/env bash
    set -euo pipefail
    bun test ./test ./scripts ./evals
    temp="$(mktemp -d)"
    trap 'rm -rf "$temp"' EXIT
    mkdir "$temp/download" "$temp/bin"
    version="$(bun toolchain/version.ts oasdiff)"
    checksum="$(bun toolchain/version.ts oasdiff-linux-amd64-sha256)"
    asset="oasdiff_${version}_linux_amd64.tar.gz"
    curl --fail --silent --show-error --location "https://github.com/oasdiff/oasdiff/releases/download/v${version}/${asset}" --output "$temp/download/$asset"
    printf '%s  %s\n' "$checksum" "$temp/download/$asset" | sha256sum --check --strict
    tar -xzf "$temp/download/$asset" -C "$temp/bin" oasdiff
    export PATH="$temp/bin:$PATH" RILL_REQUIRE_OASDIFF=1
    oasdiff --version
    uv run --no-project --with "semgrep==$(bun toolchain/version.ts semgrep)" bun --bun run turbo run test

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
    bash toolchain/run-tool.sh actionlint

workflow-prerun: workflow-lint
    bash scripts/prerun.sh

version:
    bash scripts/version.sh

[positional-arguments]
release-preview commit destination:
    bun scripts/package-release.ts "$1" "$2" --preview

[positional-arguments]
release-package commit destination:
    bun scripts/package-release.ts "$1" "$2"

tidy:
    bun scripts/tidy-repository.ts

markdown:
    uv tool run --from "rumdl==$(bun toolchain/version.ts rumdl)" rumdl check .

spelling:
    uv tool run --from "typos==$(bun toolchain/version.ts typos)" typos --hidden --exclude .git --exclude node_modules .

toml:
    git ls-files -z --cached --others --exclude-standard -- '*.toml' | xargs -0 uv tool run --from "tombi==$(bun toolchain/version.ts tombi)" tombi lint --offline --

python:
    git ls-files -z --cached --others --exclude-standard -- '*.py' '*.pyi' '*.pyw' '*.ipynb' | xargs -0 -r uv tool run --from "ruff==$(bun toolchain/version.ts ruff)" ruff check --

semgrep: semgrep-custom semgrep-public

secrets: secrets-gitleaks

[positional-arguments]
secrets-gitleaks:
    #!/usr/bin/env bash
    set -euo pipefail
    temp="$(mktemp -d)"; trap 'rm -rf "$temp"' EXIT
    asset="gitleaks_$(bun toolchain/version.ts gitleaks)_linux_x64.tar.gz"
    curl --fail --silent --show-error --location "https://github.com/gitleaks/gitleaks/releases/download/v$(bun toolchain/version.ts gitleaks)/$asset" --output "$temp/$asset"
    printf '%s  %s\n' "$(bun toolchain/version.ts gitleaks-linux-amd64-sha256)" "$temp/$asset" | sha256sum --check --strict
    tar -xzf "$temp/$asset" -C "$temp" gitleaks
    set +e
    "$temp/gitleaks" git --redact --report-path "$temp/report-git.json" --exit-code 1 . > /dev/null
    git_status=$?
    "$temp/gitleaks" dir --redact --report-path "$temp/report-dir.json" --exit-code 1 . > /dev/null
    dir_status=$?
    set -e
    failed=0
    for report in "$temp/report-git.json" "$temp/report-dir.json"; do
      count="$(jq 'length' "$report")"
      if [ "$count" -gt 0 ]; then
        jq -r --arg gate "$(basename "$report" .json)" '.[] | "\($gate): \(.RuleID) at \(.File):\(.StartLine) (secret redacted)"' "$report"
        failed=1
      fi
    done
    if [ "$git_status" -ne 0 ] || [ "$dir_status" -ne 0 ] || [ "$failed" -ne 0 ]; then
      exit 1
    fi

editorconfig:
    #!/usr/bin/env bash
    set -euo pipefail
    test -f .editorconfig || { echo "editorconfig: .editorconfig is mandatory" >&2; exit 1; }
    temp="$(mktemp -d)"; trap 'rm -rf "$temp"' EXIT
    version="$(bun toolchain/version.ts editorconfig-checker)"
    asset="editorconfig-checker-linux-amd64.tar.gz"
    curl --fail --silent --show-error --location "https://github.com/editorconfig-checker/editorconfig-checker/releases/download/v${version}/${asset}" --output "$temp/$asset"
    printf '%s  %s\n' "$(bun toolchain/version.ts editorconfig-checker-linux-amd64-sha256)" "$temp/$asset" | sha256sum --check --strict
    tar -xzf "$temp/$asset" -C "$temp" editorconfig-checker
    "$temp/editorconfig-checker" --version
    "$temp/editorconfig-checker"

shell:
    #!/usr/bin/env bash
    set -euo pipefail
    temp="$(mktemp -d)"; trap 'rm -rf "$temp"' EXIT
    asset="shellcheck-v$(bun toolchain/version.ts shellcheck).linux.x86_64.tar.xz"
    curl --fail --silent --show-error --location "https://github.com/koalaman/shellcheck/releases/download/v$(bun toolchain/version.ts shellcheck)/$asset" --output "$temp/archive.tar.xz"
    printf '%s  %s\n' "$(bun toolchain/version.ts shellcheck-linux-amd64-sha256)" "$temp/archive.tar.xz" | sha256sum --check --strict
    tar -xJf "$temp/archive.tar.xz" -C "$temp"
    "$temp/shellcheck-v$(bun toolchain/version.ts shellcheck)/shellcheck" --version
    git ls-files -z --cached --others --exclude-standard -- '*.sh' '*.bash' > "$temp/scripts.list"
    mapfile -d '' scripts < "$temp/scripts.list"
    if [ "${#scripts[@]}" -eq 0 ]; then
      echo "shellcheck: no shell scripts to check"
    else
      "$temp/shellcheck-v$(bun toolchain/version.ts shellcheck)/shellcheck" --severity=style "${scripts[@]}"
    fi

semgrep-custom:
    uv run --no-project --with "semgrep==$(bun toolchain/version.ts semgrep)" bun packages/rill-compiler/bin/rill-quality.ts rules --root . --exclude plugins/rill/skills/brainstorming

# 这三个 Pro 规则在 CE 上只返回内部错误，不能执行；保留全部社区规则。
semgrep-public:
    uv tool run --from "semgrep==$(bun toolchain/version.ts semgrep)" semgrep scan \
      --config p/default --metrics=off --disable-version-check --error --strict --jobs 1 \
      --exclude-rule javascript.crypto-js.cryptojs-weak-algorithm.cryptojs-weak-algorithm \
      --exclude-rule javascript.express.web.cors-default-config-express.cors-default-config-express \
      --exclude-rule javascript.koa.web.cors-default-config-koa.cors-default-config-koa \
      --json . | jq -e 'if .results == [] and .errors == [] and .skipped_rules == [] and (.paths.scanned | type == "array" and length > 0) then (.paths.scanned | length) else error({results,errors,skipped_rules}|tostring) end'

plugin-validate:
    bun x --bun "@anthropic-ai/claude-code@$(bun toolchain/version.ts claude-code)" plugin validate . --strict
    bun x --bun "@anthropic-ai/claude-code@$(bun toolchain/version.ts claude-code)" plugin validate plugins/rill --strict
