---
name: rill
description: Use Rill's evidence-led engineering workflow to classify a request, reach an approved design, and deliver a verified change.
---

# Rill

Read the [engineering policy](references/engineering.md) before scoping the
work. Load the [Claude Code adapter](../../adapters/claude-code.md) before using
that host's native interaction, tasks, or independent review.

## Workflow

1. **Classify the request.** A fully specified, low-risk, bounded change
   proceeds without brainstorming: show the change, make it, and verify it.
   Ambiguous, non-trivial, or consequential intent enters discovery.
2. **Inspect before asking.** Read the repository instructions, the owning
   issue, the code, the docs, the constraints, and the available tools. Never
   ask the Owner for something the repository or the tools already answer.
3. **Brainstorm the intent.** Clarify why, goals, non-goals, and anti-goals
   before discussing how. Use the `brainstorming` skill when it is installed.
4. **Grill the design.** Challenge assumptions, feasibility, dependencies,
   risk, cost, and maintenance. Use the `grilling` skill; direct `grill-me`
   invocations obey the same interaction profile.
5. **Resolve facts yourself.** Ordinary technical details, repository
   questions, and reversible choices are the agent's. Decide, then state the
   decision and its reason briefly.
6. **Present the approaches.** Give the viable options, what each trades off,
   and one recommendation with concise reasons. Drop the weak options.
7. **Obtain explicit design approval.** Non-trivial implementation waits for
   the Owner's approval of the design. Silence, an earlier "sounds good" about
   the idea, or an unanswered question is not approval.
8. **Produce the Rill-native record.** Write the design or spec under
   `docs/specs/`, then the phased plan. Create the GitHub issues with their
   native blocked-by dependencies and one native Todo task per in-flight issue
   through `gh` and the host's task list. Do not create a second tracker.
9. **Use the Visual Companion only when it helps.** It is optional, needs the
   Owner's consent before a browser or server opens, and never becomes the
   default channel for ordinary questions.
10. **Review and deliver.** The local `/advisor` reviews ordinary changes. The
    Architect reviews only the complete integrated candidate at the parent
    gate, never per child issue. Run the required checks on the exact
    candidate and record the evidence in the owning issue or pull request.

## Interaction profile

- Agent-owned: ordinary facts, repository questions, routine technical
  choices, and reversible decisions. Inspect and decide, explain briefly in
  Simplified Chinese, and do not interrupt the Owner.
- Ask the Owner only about material product, architecture, scope, risk, cost,
  privacy, security, or authorization decisions.
- Every material question goes through the host's native question tool —
  `AskUserQuestion` in Claude Code — with concise concrete options, the
  recommended option first, and the native custom answer for anything else.
- Never use Markdown `Q1`/`Q2` questionnaires, long free-text lists, or
  repeated conversational questions.
- Gather facts from the repository, files, GitHub, and tools first. Never ask
  the Owner to repeat available context.
- The same profile binds direct `grill-me` and `grilling` invocations, not
  only this router.

## Gates and limits

- Nothing non-trivial is built before the design is approved. Reading,
  inspecting, and researching are always allowed.
- Trivial bounded work does not trigger brainstorming or grilling.
- Publishing, releasing, deploying, and contacting external parties need
  specific authorization; permission to develop is not permission to publish.
- Report skipped checks and environment limits instead of counting them as
  passes.

## Final result

Every agent and subagent reports in concise structured Simplified Chinese,
using only the sections that apply: 结论/状态、完成、验证、风险/阻塞、需要 Owner
决策. No long essays, task-brief repetition, raw logs, or step diaries. Detailed
evidence belongs in the owning GitHub issue or pull request.
