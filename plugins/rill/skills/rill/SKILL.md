---
name: rill
description: Use Rill's evidence-led engineering workflow to plan, implement, review, or deliver a software change.
---

# Rill

Use this skill to carry an engineering change through to a verifiable result.

## Workflow

1. Read the repository instructions and the owning issue. Check the branch,
   worktree, and diff before editing.
2. Reproduce the relevant behavior. Record the input, command, and expected
   result before choosing an implementation.
3. Make the smallest complete change that meets the user's goal. Use the target
   design to choose boundaries and leave unrelated code alone.
4. Update code, configuration, and behavior tests together. Use a maintained
   tool or a native host feature when it meets the requirement.
5. Run focused checks while iterating. Run the required checks on the exact
   candidate. Report failures and environment limits.
6. Review scope, security, privacy, release effects, and complexity. Deliver
   through the repository's required branch and review path.

Resolve routine details from the code or a small prototype. Ask the user only
when an unresolved product choice changes the outcome.
