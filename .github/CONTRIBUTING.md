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

## Pull requests and checks

Open a focused pull request into `test`, linked to its issue. Record in the body:

- exact base and head SHAs,
- the checks run and their results,
- known exceptions and how to reproduce them,
- the recovery step if the change is reverted.

Run the local gate before opening the pull request:

```sh
bun install --frozen-lockfile
just check
bun test
claude plugin validate . --strict
claude plugin validate plugins/rill --strict
```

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

## Reporting defects

Classify a finding before fixing it. Correctness, security, privacy,
reliability, release and recovery, and required-gate defects block delivery.
Non-structural, non-behavioral, low-impact findings are recorded in the owning
issue or fixed only when the correction is clear and bounded; they do not hold
the issue open and are not looped on.
