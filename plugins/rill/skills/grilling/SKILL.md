---
name: grilling
description: Grill a plan, decision, or idea until it is defensible. Use when the user wants to stress-test their thinking, or uses any 'grill' trigger phrase.
---

# Grilling

Challenge a plan until its assumptions, feasibility, dependencies, risk, cost,
and maintenance are settled. Treat the plan as a **design tree**: every decision
branches into the decisions that hang off it.

Work the tree in **rounds**. The **frontier** is every decision whose
prerequisites are already settled — the questions you can ask now without
guessing at answers you have not heard.

## Rill interaction profile

This profile binds direct `grilling` and `grill-me` invocations, not only the
root Rill workflow.

- **Facts are yours.** Read the repository, issues, code, docs, constraints,
  and tools first. Never ask the Owner for anything you can look up yourself.
- **Routine choices are yours.** Ordinary technical choices and reversible
  decisions are agent-owned: decide, then state the decision and its reason
  briefly in Simplified Chinese.
- **Ask only material decisions.** Product, architecture, scope, risk, cost,
  privacy, security, and authorization decisions go to the Owner.
- **Use the native question tool.** Put every material question through
  `AskUserQuestion` in Claude Code: one to four concise questions, two to four
  concrete options each, the recommended option first, and the native custom
  answer for anything else.
- **No questionnaires.** Never write Markdown `Q1`/`Q2` blocks, long free-text
  lists, or repeated conversational questions.

## Rounds

Ask the whole frontier in one native question call. Word each question so its
recommended option is the answer "yes" accepts. Wait for the answers, recompute
the frontier, and ask the next round. A question whose answer depends on another
question still open in this round belongs to a later round.

## Done

The session ends when the frontier is empty: every branch of the design tree
visited, every fact looked up, nothing silently assumed. Do not act on the design
until the Owner confirms the shared understanding.
