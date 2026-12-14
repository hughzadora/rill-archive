---
name: rebuild
description: Replace a subsystem as a rebuild - pin a fallback tag, clear the old implementation, rewrite against the new plan, then remove every remaining reference. No compatibility layers.
---

# Rebuild

A rebuild replaces a subsystem instead of editing it. The old implementation is
reference material for behavior, threats, and constraints; it is not a template,
and it does not survive. The fallback tag is its recovery path, not a copy kept
in the tree. Use this skill when the owning issue calls for a rebuild-level
migration.

## Phase 1: pin the fallback

Establish the old state before touching code.

- Create an annotated tag on the exact commit being replaced:
  `git tag -a fallback/<area>-<YYYY-MM-DD> <sha> -m "<what it preserves>"`,
  then push it with `git push origin <tag>`.
- Record the tag, its commit, and the recovery command in the owning issue:
  `git switch -c recovery/<area> <tag>`.

Gate: the tag resolves to the old commit from a fresh clone, and the issue names
the recovery command. Do not continue without both.

## Phase 2: clear the old state

- Delete the old implementation, the tests that assert its internals, its
  configuration, and the documentation that describes it, in one delivery.
- Do not keep the old code in the tree "for reference". Read it from the tag
  when you need it: `git show <tag>:<path>`, or a detached worktree
  (`git worktree add --detach ../<area>-old <tag>`).
- List the callers that still reference the subsystem and record them in the
  issue.

Gate: the tree no longer implements the subsystem, and the only remaining
references are the recorded callers.

## Phase 3: rewrite against the plan

- Design from the approved target architecture and acceptance criteria. The old
  code constrains behavior, threats, and constraints, never structure, names, or
  seams.
- Land the new implementation with tests for its own contracts. Tests assert
  behavior a caller can observe, never internals of either implementation.
- Migrate every recorded caller to the new implementation.

Gate: the required checks pass on the exact new candidate, and its tests fail
when its behavior breaks. Record the candidate SHA in the issue.

## Phase 4: remove every reference

- Search the repository for the old paths, symbols, flags, configuration keys,
  and document names.
- Delete what the rewrite left behind, including transitional names that only
  exist because the old design once did.

Gate: the repository-wide search finds nothing, and the full gates pass on the
final tree.

## Prohibited

Compatibility layers do not survive a rebuild.

- No wrappers, shims, aliases, re-exports, or deprecated entry points.
- No dual code paths, and no flags that select the old implementation.
- No "keep for now" files, commented-out code, or versioned duplicates.
- No porting old unit tests that assert retired internals.

An exception exists only when the owning issue records the requirement and the
condition that removes it. Until that condition is recorded, the correct action
is deletion.

## History and recovery

The fallback tag and the issue are the history; do not keep history in code. If
the rebuild is abandoned, recover from the tag, record why in the issue, and
delete the new branch instead of leaving both implementations in the tree.

## Reporting

Record in the owning issue: the fallback tag and recovery command, the retired
paths, the caller list, the new candidate SHA, and the gate evidence for each
phase. Report skipped checks and environment limits instead of counting them as
passes.
