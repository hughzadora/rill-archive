set dotenv-load := false

# Bun owns JavaScript dependencies; just is the only task entry point.
install:
    bun install --frozen-lockfile

hooks-install:
    bun run hooks:install

check: lint format-check typecheck architecture deadcode markdown readme-check release-versions test semgrep

readme-build:
    bun packages/rill-compiler/bin/rill-compiler.ts build --config rill-compiler.json

readme-check:
    bun packages/rill-compiler/bin/rill-compiler.ts check --config rill-compiler.json

test:
    bun test

lint:
    bun run oxlint -c .oxlintrc.json .

format-check:
    bun run oxfmt --check -c oxfmt.json .

format:
    bun run oxfmt .

typecheck:
    bun run tsc --noEmit

architecture:
    bun run depcruise --validate .dependency-cruiser.cjs .

deadcode:
    bun run knip

release-versions:
    bun scripts/check-release-versions.ts

[positional-arguments]
release-prepare destination:
    bun scripts/prepare-release.ts "$1"

[positional-arguments]
release-package commit destination:
    bun scripts/package-release.ts "$1" "$2"

tidy:
    bun scripts/tidy-repository.ts

markdown:
    uvx --from "rumdl==$(bun toolchain/version.ts rumdl)" rumdl check .

semgrep:
    uvx --from "semgrep==$(bun toolchain/version.ts semgrep)" semgrep scan --config auto --error --jobs 1 .
