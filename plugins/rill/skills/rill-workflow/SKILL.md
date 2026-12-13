---
name: rill-workflow
description: Route and resume applicable engineering responsibilities in an active Rill session.
disable-model-invocation: true
---

# Rill workflow

## Route by evidence

Start from the user's intent, existing issue, decisions, code, tests, and artifacts. Route once by evidence and risk:

- Resolve incomplete product intent with [Brainstorming](../brainstorming/SKILL.md), then use [Grilling](../grilling/SKILL.md) for consequential requirements. Ask only for the material Owner decision that remains open.
- Answer a factual lookup, or a read-only review or diagnosis, directly: inspect and report, do not enter a staged path or register delivery tasks.
- Use [Quick Change](../rill-quick-change/SKILL.md) for one obvious low-risk fix.
- Use [Migration](../rill-migration/SKILL.md) when replacing an existing behavior or system.
- For substantial work, apply the relevant responsibilities among [Specify](../rill-specify/SKILL.md), [Plan](../rill-plan/SKILL.md), [Tasks](../rill-tasks/SKILL.md), [Implement](../rill-implement/SKILL.md), [Validate](../rill-validate/SKILL.md), and [Deliver](../rill-deliver/SKILL.md). Reuse outcomes that already hold; do not manufacture stages or artifacts.
- Route a release through [Deliver](../rill-deliver/SKILL.md) and its versioning guidance; allocation and publication stay with the repository's release automation, not an ad hoc tag.
- Enter Observe or Evolve only when actual evidence or a new task warrants follow-up.

## Execute and resume

The agent chooses and invokes or reads the next applicable skill without asking the Owner to select a stage or say “continue”. Rill's stage skills are user-invocable in this host, so read the applicable installed `SKILL.md` directly at the point of need; a direct read is guidance, not a native skill call, and neither is execution evidence. After a real decision or acceptance, continue automatically within scope. A failed check or actionable review returns to implementation; rerun affected verification, within the [review and correction limits](../rill/references/review-limits.md). On resume, inspect the issue, branch, code, and artifacts, reuse valid decisions, and restart only invalidated work.

## Track execution natively

For substantial execution, register the work in the host's native task facility — the task tools this host exposes, such as creating, updating, and listing tasks — rather than only in prose or a status file. [Tasks](../rill-tasks/SKILL.md) owns the native task and issue workflow; follow it. The GitHub Issue remains the project scope and acceptance authority; the session's tasks track execution, and no second tracker or state ledger is kept.

When the host offers no native task facility, disclose that and use minimal in-session planning instead of fabricating task actions. An assertion about a native action must rest on a call the host actually performed, not on a description of one.

Use installed pstack guidance when relevant. Keep its execution model, Rill's Owner Policy, real acceptance gates, and protected actions. Stop at a material unresolved decision, required human acceptance, protected action, blocker, or completion of the authorized work.
