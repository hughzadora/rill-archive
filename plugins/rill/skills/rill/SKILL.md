---
name: rill
description: Use Rill's evidence-led engineering workflow to plan, implement, review, or deliver a software change.
---

# Rill

Read the [engineering policy](references/engineering.md) before scoping the
work. Load the [Claude Code adapter](../../adapters/claude-code.md) before using
that host's native interaction, tasks, or independent review.

## Workflow

1. **Scope.** Read repository instructions and the owning issue. Check the
   branch, worktree, and diff before editing.
2. **Implement.** Reproduce the relevant behavior and identify the expected
   result. Change the implementation and its behavior checks together.
3. **Verify.** Run focused checks while iterating, then run the required checks
   on the exact candidate.
4. **Deliver.** Review the evidence and follow the repository's required branch
   and review path.
