# Claude Code adapter

- Invoke `/rill:rill` from the native command menu. Invoke another installed
  skill through `Skill` when its guidance is needed. Use upstream pstack skills
  from their own installation when present; Rill does not bundle them.
- Ask unresolved material questions through `AskUserQuestion`. Use concrete
  options and the native custom answer when a choice is needed. If the tool is
  unavailable and the decision is required, pause instead of assuming consent.
- Track multi-step work through the host's native tasks. Keep scope, decisions,
  and durable evidence in the owning issue rather than in a second task ledger.
- Use the configured local `/advisor` for independent review. If it is
  unavailable, report the missing review; do not substitute self-review or claim
  it ran. This is separate from any owner-arranged Architect review.
