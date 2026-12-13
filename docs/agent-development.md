# Agent Development Handbook

This handbook turns the repository rules in [AGENTS.md](../AGENTS.md) into a working development flow. GitHub owns scope, decisions, acceptance, and evidence; the handbook explains how to carry that work out.

## Repository map

| Area | Responsibility |
| --- | --- |
| `plugins/rill/skills/` | User-facing agent workflows, skills, host integration, and their local references |
| `hooks/` | Claude Code hook implementation |
| `packages/rill-compiler/` | The separately versioned compiler package and its `rill-compiler` / `rill-quality` binaries |
| `scripts/` | Repository checks, metadata, README orchestration, and release-specific commands |
| `evals/` | Behavioral evaluation fixtures, isolation, and runner |
| `.github/workflows/` | CI, release, security, and protected-promotion automation |
| `rill-compiler.json` | Root README compiler input; the generated README is not edited directly |

The approved architecture separates Core, Capabilities, Host Adapters, Tooling, and Governance. These are target design boundaries, not a mandate to preserve current implementation seams. Design new modules around their target responsibilities and contracts, even when that means replacing several existing areas at once. Keep host-neutral capability guidance independent of Claude Code lifecycle details. Claude Code is the current full lifecycle adapter; verify other hosts before claiming their hook or lifecycle support. See the parent program issue for the target architecture and acceptance criteria; inspect current code only to discover behavior, risks, and constraints that the redesign must address.

## Work intake and scope

1. Read the parent issue and the owning child issue completely. The parent owns program-level decisions and final acceptance; the child owns the current unit's scope and observable acceptance.
2. Check the latest `test` SHA, branch protections, current CI status, and the worktree status before editing.
3. Use the current session's native Todo task for visible execution progress. Keep it aligned with the issue and actual state.
4. If a product or architecture choice remains unresolved, ask through the native `AskUserQuestion` UI. Routine technical choices are the Agent's responsibility.
5. Keep a change within the current issue. If new work is required and not covered by an approved issue, create a separate linked issue and branch instead of silently widening scope.

## Atomic patches and debugging

Keep commits small and independently verifiable. Include only definitions used by the current patch; introduce an abstraction when real callers need it, not speculatively for later phases. Each commit should leave a buildable, testable tree so regressions can be located with `git bisect`. Keep the failure input, command, and exact SHA reproducible; reduce failures to a minimal case and verify the fix against it. Prefer a deterministic command suitable for `git bisect run` when debugging a regression across history.

Use a concise Conventional Commits header accepted by commitlint, such as `type(scope): subject`. Put concise `Why:` and `How:` context in the description/body, not in the header. The P1 lefthook and commitlint configuration is the enforcement mechanism; this example only illustrates the format.

```text
docs(agent): align commit guidance with commitlint

Why: standardize commit headers.

How: put reasoning in the commit body.
```


When parallel worktrees finish, inspect `git worktree list` and remove task-owned stale or expired worktrees promptly. Check for uncommitted work and confirm ownership before removing one.

## Branch, implementation, and integration

- Create a focused branch from the latest `origin/test` for each issue or approved unit of work.
- Use an isolated worktree for concurrent changes. One writer owns a worktree at a time.
- Preserve security, privacy, release integrity, branch protections, and required acceptance as outcomes. Replace old implementations or checks that constrain the target design, while keeping those outcomes effective.
- Merge once the approved target design's required checks pass. Confirm the integrated `test` result before starting dependent work.
- Keep each PR focused on an independently testable unit, while allowing its implementation to replace or remove multiple legacy modules where needed to reach the target architecture.

- Do not bump a formal version or publish a release for a single Phase. All planned Phases belong to one coordinated release.

For a multi-issue parent program, individual child issues do not get a ChatGPT review. Local `/advisor` review and required CI are the normal per-change safeguards. After the parent issue and every child issue have been delivered into `test`, the Architect reviews the complete `test` branch once at the parent-level final gate, before promotion to `main`. ChatGPT reviews the integrated parent result, not an individual sub-issue. Do not block the next child issue on a per-phase Architect review.

## Rebuild without legacy drag

Existing code, interfaces, checks, and workflow layout are evidence about current behavior and known risks, not constraints on the new design. Start from the approved target architecture and desired product behavior. Do not preserve compatibility layers, old APIs, wrappers, duplicate paths, or existing file/module boundaries by default. Replace entire components and migrate or remove their callers within the approved delivery. Keep a legacy behavior only when an explicit acceptance, user-facing contract, security requirement, or migration requirement needs it; document that reason and a concrete removal condition. Replace checks that enforce obsolete architecture, and prove the new design with tests for its intended contracts and failure modes.

## Review responsibilities

| Reviewer | Responsibility | When |
| --- | --- | --- |
| Implementing Agent | Research, implementation, diagnosis, relevant checks, GitHub issue/PR evidence, delivery coordination | Every change |
| Local `/advisor` | Independent ordinary code review, minor defects, and bounded corrections | Per change or when a material technical question needs another view |
| ChatGPT / Architect | Parent-level architecture, module contracts, cross-issue effects, complete integrated `test` branch, final promotion readiness | Once the parent and all children are in `test`, at the final parent gate; not per child issue |
| Owner | Product direction, scope, acceptance, and material architecture/tradeoff decisions | Through native `AskUserQuestion` when unresolved |

Treat review findings according to the repository's [review limits](../plugins/rill/skills/rill/references/review-limits.md). Only material correctness, security, privacy, reliability, violations of approved target contracts, release/recovery, or required-gate failures block delivery. Do not treat an old internal API or accidental behavior as a target contract. A review does not start an unlimited repair cycle.

## Verification workflow

Use the narrowest checks while editing, then the full relevant checks on the candidate branch. Current root commands are:

```text
bun install --frozen-lockfile
bun run check
bun test
claude plugin validate . --strict
```

`bun run check` includes repository, metadata, README/compiler, and Semgrep rule checks. `bun test` runs the Bun test suite. `claude plugin validate . --strict` validates the plugin bundle. Use CI for hosted-only checks, cross-platform coverage, or tools unavailable locally.

Record each command's actual result. Separate:

- pass;
- fail caused by the change;
- known pre-existing or environment-limited failure;
- not run, with a reason.

Do not report a skipped check as passing. Do not infer candidate success from a different SHA. A merged PR is not considered integrated until CI on the resulting `test` commit is confirmed.

P1 is establishing `just` as the shared task entry point and bringing CI/local commands into alignment. Until that work is implemented and merged, invoke the current commands above directly; do not document future recipes as available.

## Documentation and generated output

- The root `README.md` is generated. Edit `rill-compiler.json`, then run `bun run readme:build` and verify the drift check.
- The package README is generated from `packages/rill-compiler/rill-compiler.json`; run `bun run readme:build:package` after changing its input.
- Put project development documentation under root `docs/`, outside compiler package inputs, unless the parent issue approves another location.
- Keep the handbook about reusable process. Record changing decisions, architecture rationale, evidence, and blockers in GitHub issues and PRs.
- The parent program issue #145 defines the seven-part 5S Codebase Philosophy: 归位、简洁、边界、一致性、持续整理、可交接性、完成标准. Refer to that single source rather than creating a competing paraphrase.

## Toolchain and hooks

The Owner-selected tools are:

- `bun` manages package dependencies and JavaScript tooling;
- `just` names and orchestrates project tasks;
- `lefthook` runs fast staged-file checks as Git hooks;
- `uv tool install <tool>==<version>` installs pinned non-JavaScript tools.

Exact-version npm tools are declared in `devDependencies` and locked by `bun.lock`. Each non-JavaScript tool's version has one authoritative source beside its enforcement code; CI reads that source rather than copying the number into workflow YAML. Do not add `mise`, `hk`, Pkl, or repository `.sh`/`.bash` files. The actual tools and recipes become available only when their implementation lands; check the current branch before relying on them.

## Release and recovery

- `plugin.json` and compiler package version ownership are governed by the parent program's release policy; do not infer that one manifest is authoritative for both release units.
- `bun run release:plan` is read-only. `bun run release:verify` verifies the consumer installation from the release tarball.
- Releases are immutable GitHub artifacts, not npm publications.
- Preserve acceptance evidence, protected promotion, artifact identity, checksums, and recovery guarantees.
- Do not create or overwrite formal releases during implementation Phases. The parent-level final review and acceptance precede the coordinated release and protected `test` to `main` promotion.

## Pull request handoff

A focused PR should state:

1. The issue and user-visible outcome.
2. Why the change is needed and its boundaries.
3. Exact base and head SHAs.
4. Files or contracts changed.
5. Commands run and actual results, including known exceptions.
6. Local `/advisor` outcome and disposition of material findings.
7. Risks, recovery or rollback, and any remaining blocker.

Keep substantive design decisions and durable evidence in the linked issue. Do not use the PR body as a second long-lived decision log.
