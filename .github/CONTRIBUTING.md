# Contributing to Rill

This file holds the GitHub-facing operation steps for Rill. The durable rules
that govern them, the defect discipline, and the rebuild principles live in
[AGENTS.md](../AGENTS.md). The repository map and working flow live in the
[Agent Development Handbook](../docs/agent-development.md).

## Where work comes from

GitHub issues own scope, decisions, acceptance, and evidence. The parent issue
owns program-level decisions and final acceptance; each child issue owns one
unit of scope and its observable acceptance criteria. There is no other tracker.

While a child issue is in flight, keep one native Todo task for it in the
working session. The Todo shows live progress and never replaces the issue as
the record.

## Set up a working checkout

Full verification targets Linux x86-64 with Git, Bash, jq, curl, tar, unzip
and sha256sum. Install the exact bootstrap versions, not whatever happens to be
on PATH.
For example, with Python and pip available for bootstrap only:

```sh
set -euo pipefail
tools=$(mktemp -d)
python3 -m venv "$tools/venv"
. "$tools/venv/bin/activate"
python -m pip install "uv==$(jq -r .uv toolchain/versions.json)"
uv pip install "rust-just==$(jq -r .just toolchain/versions.json)"
bun_version=$(<.bun-version)
mkdir "$tools/download" "$tools/extracted"
base="https://github.com/oven-sh/bun/releases/download/bun-v${bun_version}"
curl -fsSL "$base/bun-linux-x64.zip" -o "$tools/download/bun-linux-x64.zip"
curl -fsSL "$base/SHASUMS256.txt" | grep -E '  bun-linux-x64[.]zip$' |
  (cd "$tools/download" && sha256sum -c -)
unzip "$tools/download/bun-linux-x64.zip" -d "$tools/extracted"
export PATH="$tools/extracted/bun-linux-x64:$PATH"
just install
just check
```

`just install` checks Bun, uv and just, performs a frozen Bun install
(including the guarded Lefthook installer) and installs managed Python.
`just check` resolves exact tools through uv on demand. Every recipe reaches
uv through `toolchain/tool.sh`, which uses the pinned version and fetches it
when the one on PATH differs, so a stray uv elsewhere on PATH cannot change
which one runs. See the
[handbook](../docs/agent-development.md) for version sources and task boundaries.

## Branch and worktree lifecycle

1. Read the owning issue completely and check the latest `test` SHA, branch
   protections, CI status, and worktree state before editing.

2. Cut one focused branch from the latest `origin/test`:

   ```sh
   git fetch origin test
   git switch -c feature/<scope> origin/test
   ```

3. Use one linked worktree per concurrent task, so no two writers share a
   checkout:

   ```sh
   git worktree add ../<scope>-wt -b feature/<scope> origin/test
   ```

4. Keep each change independently testable. Do not stack unmerged work on one
   branch, and do not widen scope past the owning issue. New work gets a new
   linked issue and a new branch.

## Commits

Follow Conventional Commits; `commitlint` enforces it on every commit. Put the
why in the subject when it is a breaking change, and put the why and the how in
the body:

```text
feat(scope): what changes

Why: why it was needed.
How: how it was implemented and verified.
```

## Run the repository checks

Run `just check` before every pull request. It includes both strict host
validations, all workspace tests, full public and custom Semgrep scans and
release guards. CI runs the same command; it also checks
PR messages with `just commits <base-sha> <head-sha>`. Use `just test` for
the test tier alone. `just evals` runs the separate model-backed suite through
the host's own evaluator, so it needs a signed-in account and network access
and is never part of `check`. A failing gate blocks the change.

## Edit the README

The README is generated: edit `readme.source.md`, never `README.md`. Badges and
the version come from `rill-compiler.json` and `plugin.json`.

```sh
just readme-build   # regenerate README.md from readme.source.md
just readme-check   # fail if README.md is stale, without writing
```

Commit `readme.source.md` and the regenerated `README.md` together; the drift
check rejects a commit where they disagree.

The installed Lefthook pre-push hook runs the prerun on every branch except
`main` and `test`, so any branch prefix is covered.
Before pushing a PR branch, fetch `origin/test`, commit the changes and run
`just workflow-prerun` on Linux. It runs `just workflow-lint`
(actionlint), merges HEAD into a temporary clone of `test` and runs the CI
`verify` job with act on the local host. Only run trusted
changes. Install the pinned tools first. The job verifies every bootstrap
version before it runs a step. Resolve failures before pushing. Hosted checks
remain required.

## Pull requests and checks

Open a focused pull request into `test`, linked to its issue. Record in the body:

- exact base and head SHAs,
- the checks run and their results,
- known exceptions and how to reproduce them,
- the recovery step if the change is reverted.

The required checks on `test` are `verify` and `analyze (javascript-typescript)`.
Merge only after both pass, and after the independent `/advisor` review. The
Architect reviews the complete integrated `test` branch once at the parent gate,
not each child issue.

## After merge

Clean up immediately, before starting the next issue:

```sh
git worktree remove <path>   # the merged task's worktree
just tidy                    # sweep every landed branch and worktree
```

A pull request lands as a squash commit, so its branch is never an ancestor of
`test` and `git branch -d` refuses it. Let `just tidy` decide instead.

The exception is a pull request whose whole purpose is ancestry: syncing `main`
into `test`, and the promotion of `test` into `main`. Squashing one of those
flattens the parent it exists to create, so it lands as a merge commit and its
branch is deleted by hand after `just tidy` reports it as still unlanded.

`just tidy` removes worktrees whose branch is landed in the base (by
default `origin/test`) and deletes those branches, and prunes stale worktree
administrative files. A branch is landed when it is an ancestor of the base or
when `git cherry <base> <branch>` reports no patch the base lacks, so a squash
merge counts and a branch with any unmerged commit is kept. It never touches
work with uncommitted changes, a branch that is not landed, `main`, `test`, or
the checkout the command itself runs in, and it reports what it left in place.
It uses `git branch -D` only after
checking that landing and confirming no worktree uses the branch.

Begin the next issue from the fresh `test` tip, not from a stale branch.
