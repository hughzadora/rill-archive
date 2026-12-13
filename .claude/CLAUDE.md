# Rill — Claude Code instructions

This file is the Claude Code entry point and keeps the host-specific rules and root commands available in the session. Follow the repository-wide [Agent Engineering Guide](../AGENTS.md) for the complete rules and the [Agent Development Handbook](../docs/agent-development.md) for the working process.

## Repository commands

Run from the repository root:

- `bun install --frozen-lockfile`
- `bun run check`
- `bun test`
- `claude plugin validate . --strict`

For the generated root README, edit `rill-compiler.json` and run `bun run readme:build`. For the compiler package README, edit `packages/rill-compiler/rill-compiler.json` and run `bun run readme:build:package`.

## Claude Code requirements

- Use native `AskUserQuestion` for every Owner-facing product or architecture decision. Do not replace the choice UI with ordinary conversational questions. Resolve routine technical choices independently.
- Use the native session Todo list for phased work and keep it synchronized with the actual state. GitHub issues, branches, commits, and PRs remain the collaboration record.
- Use `/advisor` for independent review of ordinary code changes and bounded defects. ChatGPT reviews a complete parent program's integrated `test` branch only after the parent and all child issues are delivered into `test`; ChatGPT does not review a single phase or sub-issue.
- Keep each change in its approved issue scope. Use a focused branch from the latest `test` and an isolated worktree when work is concurrent.
- Preserve security, privacy, release integrity, branch protection, required checks, and unrelated work. Never force-push shared branches, reset protected branches, discard unknown changes, bypass required checks, or merge development work directly into `main`.
- Do not publish, release, deploy, or contact external parties without authorization for that specific action. Do not add secrets or private user data to commits, logs, or external requests.
- Report test and CI results accurately. Distinguish pass, change-caused failure, known environment limitation, and not run. Never claim evidence from another SHA applies to the candidate.

## Toolchain decisions

The selected project tools are `bun` for package management, `just` for task orchestration, `lefthook` for Git hooks, and `uv` for pinned non-JavaScript tools. Do not add `mise`, `hk`, or Pkl. Do not add repository `.sh` or `.bash` scripts. Until the P1 toolchain change is implemented, use the repository commands above and verify the current branch before relying on planned `just` recipes.

Keep this file concise and Claude-specific. Put shared policy in `AGENTS.md`; do not duplicate the full handbook here.
