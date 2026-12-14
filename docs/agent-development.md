# Agent Development Handbook

This handbook turns the durable rules in [AGENTS.md](../AGENTS.md) into a
working development flow. GitHub owns scope, decisions, acceptance, and
evidence; the handbook explains how to read the repository and how the work is
carried out. Operation steps live in
[CONTRIBUTING](../.github/CONTRIBUTING.md).

## Repository map

| Area                                      | Responsibility                                                                      |
| ----------------------------------------- | ----------------------------------------------------------------------------------- |
| `plugins/rill/skills/`                    | User-facing agent workflows, skills, and their local references                     |
| `plugins/rill/adapters/`                  | Host-specific mapping for the current full-lifecycle adapter                        |
| `packages/rill-compiler/`                 | The separately versioned compiler package and its binaries                          |
| `scripts/`                                | Repository checks, release preparation and packaging, metadata                      |
| `evals/`                                  | Behavioral evaluation fixtures, isolation, and runner ([guide](../evals/README.md)) |
| `.github/`                                | Workflows, Dependabot, collaboration files, repository metadata                     |
| `readme.source.md` + `rill-compiler.json` | README authoring input; the generated README is never edited directly               |

The target architecture separates Core, Capabilities, Host Adapters, Tooling,
and Governance. These are design boundaries for new work, not a map of
historical seams.

## Work intake and scope

1. Read the parent issue and the owning child issue completely. The parent owns
   program-level decisions and final acceptance; the child owns the current
   unit's scope and observable acceptance.
2. Check the latest `test` SHA, branch protections, CI status, and worktree
   state before editing.
3. Use the session's native Todo task for visible progress, one per GitHub
   child issue.
4. Surface unresolved product or architecture choices through the host's
   native decision mechanism. Routine technical choices are the agent's
   responsibility.
5. Keep a change within the owning issue. New work needs a new linked issue
   and branch, not a silently widened scope.

## Branch, worktree, and integration lifecycle

The operation steps, commit conventions, pull request contents, and post-merge
cleanup are in [CONTRIBUTING](../.github/CONTRIBUTING.md). The rules that
govern them:

- One focused branch per issue, cut from the latest `origin/test`. One writer
  per worktree; concurrent tasks get their own worktrees.
- Merge after the issue's required checks pass, then clean up the worktree and
  the branch immediately, with `just tidy` for the sweep.
- `just tidy` is deliberately conservative: it removes worktrees whose branch
  is fully merged into `origin/test` and deletes those branches, prunes stale
  worktree administrative files, and reports, but never touches, anything with
  uncommitted changes or an unmerged branch. `main`, `test`, and the current
  worktree are always protected. Nothing is force-deleted.
- A clean `git worktree list` and `git branch` are part of completing a phase,
  not housekeeping to defer.
- Start the next issue from the fresh `test` tip.

## Review responsibilities

| Reviewer           | Responsibility                                                                                   | When                                                  |
| ------------------ | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------- |
| Implementing agent | Research, implementation, checks, issue and PR evidence                                          | Every change                                          |
| Local `/advisor`   | Independent code review, bounded defect classification                                           | Per change                                            |
| Architect          | Parent-level architecture, contracts, the complete integrated `test` branch, promotion readiness | Once at the parent gate; never per child issue        |
| Owner              | Product direction, scope, acceptance                                                             | Through the native decision mechanism when unresolved |

## Defect handling

Classify before fixing. Correctness, security, privacy, reliability,
release and recovery, and required-gate defects block the change.
Non-structural, non-behavioral, low-impact findings are recorded in the owning
issue, or fixed only when the correction is clear and bounded, and the work
moves on. There is no unbounded repair loop, no reopening a phase for polish, and
no escalating every small issue upward.

## Rebuild-level migrations

When migrating or replacing a subsystem:

1. Establish the fallback tag on the old state, for example
   `fallback/<area>-<date>`, so recovery is always possible. The tag is the
   recovery path, not a copy kept in the tree.
2. Clear the old implementation, its tests, configuration, and documentation in
   one delivery. Read old code from the tag when it is needed as reference.
3. Fully rewrite per the approved target architecture and current acceptance. The
   original code constrains outcomes, not structure. Compatibility layers,
   wrappers, aliases, deprecated APIs, and transitional shims do not survive; if
   temporary retention is unavoidable, the owning issue records the requirement
   and its removal condition.
4. Remove every remaining reference: old paths, symbols, flags, and documents
   are deleted in the same delivery, every caller is migrated, and the new
   design is proven by tests for its own contracts.

## Evals

Behavioral evaluation has its own isolation, baseline evidence, and runner
contract in [evals/README.md](../evals/README.md). Model-backed runs need the
stated filesystem boundary, credentials, and budget, and are not part of
`just check`.

## Releasing

One coordinated release batch per program, prepared once on `test` by
`just release-prepare` and packaged from an exact commit by
`just release-package`. Individual phases never bump versions or publish.
Version authority and the candidate lifecycle are specified in
[AGENTS.md](../AGENTS.md) and the
[release README section](../README.md#development).
