# Engineering policy

The owner sets intent, acceptance, and authorization. Resolve routine technical
choices from evidence. Ask only when a material decision remains unresolved.
Preserve unrelated work, protect secrets, and use the repository's required
review and release gates. Do not infer authorization to publish or deploy from
permission to develop.

## 5S principles

1. **归位 (Ownership).** Put each responsibility beside its owner and keep one
   authoritative source for each contract.
2. **简洁 (Simplicity).** Prefer deletion, maintained tools, and the smallest
   complete design. Do not add prose to substitute for an enforceable mechanism.
3. **边界 (Boundaries).** Validate inputs where they enter. Keep dependencies
   explicit and do not reach into another module's private implementation.
4. **一致性 (Consistency).** Use established interfaces and conventions. When a
   contract changes, migrate its callers and checks together.
5. **持续整理 (Continuous upkeep).** Remove obsolete paths and duplicated policy
   in the same change. Do not keep transitional code without a verified need.
6. **可交接性 (Handoff).** Leave the owning issue, exact candidate, and
   verification evidence sufficient for the next person or agent to act.
7. **完成标准 (Definition of done).** Prove the actual deliverable meets
   acceptance. Report skipped checks and environment limits instead of counting
   them as passes.

For adapted guidance and its upstream notice, see the
[pstack attribution](../../rill-heritage/references/pstack-LICENSE).
