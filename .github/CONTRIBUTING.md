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

Rill needs Bun, just, uv, and Bubblewrap. CI pins the versions and is the
authoritative source for them; match the pins locally or accept the newest
release.

| Tool       | Version source                                 | Role                                  |
| ---------- | ---------------------------------------------- | ------------------------------------- |
| Bun        | `.bun-version`                                 | Runtime, package manager, test runner |
| just       | `.github/workflows/ci.yml`                     | The only task entry point             |
| uv         | `.github/workflows/ci.yml`                     | Runs the pinned `rumdl` and `semgrep` |
| Bubblewrap | distribution package                           | Eval runner sandbox                   |
| oasdiff    | `packages/rill-compiler/quality/versions.json` | OpenAPI contract tests                |

Install the locked JavaScript dependencies first:

```sh
bun install --frozen-lockfile
```

`just check` runs the pinned Markdown and Semgrep tools through `uvx`, so `uv`
must be on `PATH` even before you install anything with it. The OpenAPI
contract tests use `oasdiff` when it is available; CI enforces it by setting
`RILL_REQUIRE_OASDIFF=1`, and the exact download and SHA-256 verification
commands are in `.github/workflows/ci.yml`.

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

`just check` is the umbrella gate. It runs `oxlint`, `oxfmt --check`,
`tsc --noEmit`, dependency-cruiser, Knip, `rumdl check .`, the README drift
check, the release version check, `bun test`, and a Semgrep scan. Run it before
every pull request, together with the host validation that CI performs:

```sh
just check
claude plugin validate . --strict
claude plugin validate plugins/rill --strict
```

`bun test` is part of `just check`; run it alone while iterating. The eval
runner tests need Bubblewrap. Model-backed eval runs are separate from the
gates and are documented in `evals/README.md`. A failing gate blocks the
change; classify any other finding with the defect discipline in
[AGENTS.md](../AGENTS.md).

## Edit the README

The README is generated: edit `readme.source.md`, never `README.md`. Badges and
the version come from `rill-compiler.json` and `plugin.json`.

```sh
just readme-build   # regenerate README.md from readme.source.md
just readme-check   # fail if README.md is stale, without writing
```

Commit `readme.source.md` and the regenerated `README.md` together; the drift
check rejects a commit where they disagree.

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
git branch -d <branch>       # the merged branch
just tidy                    # sweep everything at once
```

`just tidy` removes worktrees whose branch is fully merged into the base (by
default `origin/test`) and deletes those branches, and prunes stale worktree
administrative files. It never touches work with uncommitted changes, a branch
that is not merged, `main`, `test`, or the checkout the command itself runs in,
and it reports what it left in place. Nothing is force-deleted.

Begin the next issue from the fresh `test` tip, not from a stale branch.
