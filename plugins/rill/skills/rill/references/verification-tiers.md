# Verification tiers and commit hygiene

Run the cheapest check that can catch a defect at the point where the defect can appear. Select checks from the actual issue hierarchy, approved scope, change impact, and freshness of existing evidence. The full suite is reserved for parent integration candidates and independent changes whose risk requires it; it is not the default for every child issue or PR. Tiers narrow scope; they never weaken a required check, and a skipped check is reported as skipped, not as passing.

## Tiers

| Tier | When | Runs | Cost |
| --- | --- | --- | --- |
| 0. Editor and commit hygiene | Every save and commit | EditorConfig normalization; staged-only format and lint; Conventional Commit message check | Seconds |
| 1. Fast local | While editing | Formatter check, lint, type check, and unit tests for the affected files, package, or workspace | Seconds to a minute |
| 2. Affected scope | After a coherent change | Architecture and dead-code checks, deterministic anti-bypass (Semgrep) rules, any documentation or generated-file checks the project actually defines, and the affected workspace's build and integration tests | Minutes |
| 3. Full repository | Parent integration scope or independent change risk warrants full coverage | Whole-repository format, lint, type check, unit and integration tests, architecture, dead code, documentation or generated-file checks when the project has them, security, and production build; accessibility checks when the change is user-facing | Minutes |
| 4. UI and browser | Material UI or user-journey change, or an explicit acceptance requirement | Playwright against the production build, covering the main journey and relevant failure/recovery paths | Minutes |

Rules:

- A defect that a tier would catch must not be left for a later tier merely to save time. Move up a tier when the change crosses module boundaries, alters a public contract, or touches code with weak local coverage.
- Determine parent/child from the repository's native issue relationship. Do not infer hierarchy from issue numbering, paired work across repositories, milestone, or prose.
- A parent issue owns shared design and contracts, delivery order, downstream impact tracking, and integration acceptance. A child issue inherits approved parent decisions and checks its own acceptance criteria plus affected dependencies.
- If a child needs to change a shared contract, stop implementation until the parent records the decision. Identify affected downstream issues and determine which existing evidence becomes stale; rerun only checks invalidated by the changed scope or candidate.
- Documentation-only children run the documentation, schema, and Markdown checks the project actually defines, not the application suite by default. Shared-contract children run contract tests and checks for affected callers/dependencies. Parent integration candidates run the combined checks appropriate to the integrated scope.
- Tier 3 is not an automatic review gate for every issue or PR. Select it for parent integration candidates when the integrated scope warrants it, and for independent changes whose stated risk warrants full coverage. Repository-required branch checks always apply.
- Tier 4 is conditional; run it for material UI/user-journey changes or explicit acceptance requirements.
- Reuse a passing result for the same candidate and relevant scope. Link child results as evidence for their own SHAs; they do not establish that a different parent integration SHA passed. Verify the combined scope and affected interfaces on the parent candidate. Record checks, evidence SHA, and reasons for skips or stale results. A checklist alone cannot establish a pass.
- Preserve the exit status of every check you run. Never discard a failure with a masking operator or a pipe to a truncating reader that reports the reader's status instead of the command's. If output must be shortened, capture the real exit status first (or enable `pipefail`) and report it with the evidence. A passing command whose failure was masked is not a pass, and a failed check that was never observed cannot be recovered from.

Local tool availability is host-specific: inspect the active shell's `PATH`, aliases/functions and project pins before concluding a tool is absent. Prefer an installed equivalent under its actual command name (for example `fdfind`, `batcat`, or `difft`) and preserve the project's pinned version. Install only a missing tool that the task actually needs, through the existing managed user-level source such as mise; verify the resulting executable and version. If that path requires privilege, broader host changes, or unavailable authorization, stop and report the blocker instead of using `sudo`, changing security policy, or upgrading unrelated tools.

For an interactive development or review server that must be reached from another authorized machine, inspect the project's actual start command and host setting first. Prefer binding only to this host's verified Tailnet IP; use an all-interface bind only when the project requires it and the existing host/network policy makes that safe. Never change firewall, Tailnet ACL, routes, or public port exposure as part of preview setup. Keep test databases, credentials, production services, and internal-only endpoints off the preview.

Verify the running build, readiness response, listener address and port, owning process, and intended page from the remote peer itself. Give the peer a Tailnet IP or MagicDNS URL, never a loopback or wildcard address. Probe a loopback-only listener from that peer as a negative control when validating the setup. Record the command, endpoint, peer, result, and service lifetime; stop only the process started for this preview and verify its listener is gone. Local HTTP success alone is not remote acceptance.

## Anti-bypass rules

Predictable ways to fake a pass belong in deterministic static checks, not in reviewer vigilance alone. Rill runs local [Semgrep Community Edition](../../../../../packages/rill-compiler/quality/no-cheating.yaml) rules in the normal check (`bun run check`):

- Swallowed errors, fake-success check functions, weakened or skipped tests, unjustified `as any`, inline suppressions without a recorded reason, hardcoded home-directory paths, and floating promises.
- Each rule is tested with a true positive at an exact line and a legitimate negative; `bun run check:rules:fixtures` proves the rules fire where they should and stay quiet on protocol constants, fixtures, intentional configuration, and documented exceptions.
- A scanner that is missing or fails to run fails the gate; a nonzero exit, a nonempty error list, a partial parse, a skipped rule or file, and an empty scanned scope are all failures, never an empty pass. A result that contradicts the exit status is also a failure.
- Generated-file drift is not guessed from statement patterns: the compiler compares each generated output with its authority and fails with `output-stale` when they differ.
- Static rules do not prove correctness. Behavior tests, contract and drift checks, and independent review remain required; rules cover only what a pattern can determine, and an executable check (not a new rule) covers risks Semgrep cannot see.

Examples:

- **Documentation child:** validate the schemas, generated outputs, and Markdown formatting the project actually defines, where configured. No application suite by default; required checks still apply.
- **Shared-contract child:** test the changed contract and affected callers/integration paths. If the approved contract must change, get the parent decision first and identify which downstream evidence is invalidated.
- **Parent integration candidate:** combine the required checks for the included children and interfaces on the parent candidate, and use the full repository tier if its scope or risk calls for it.
- **Independent high-risk change:** a shared runtime upgrade with weak isolated coverage may warrant a full build and regression suite. Record why focused checks are insufficient.

## EditorConfig baseline

Use EditorConfig for the properties every editor and tool must agree on, independent of language:

- UTF-8 encoding, LF line endings, a final newline, and trimmed trailing whitespace.
- Indentation size and tabs versus spaces, set per file type where the language convention differs.
- No blanket rules that fight the project's formatter. The formatter owns actual code formatting; EditorConfig owns the cross-editor baseline. Do not add a second formatter.

## Git hooks

Use Lefthook (or the repository's native hook manager) and Commitlint for Conventional Commits. Do not hand-roll hook scripts when a maintained hook manager is available.

- **pre-commit:** operate on the staged file list only. Format staged files and re-stage the formatter's changes through the hook manager's supported mechanism, then lint only those files. Guard the partial-staging case: when a file has both staged and unstaged hunks, format the staged content only (or warn and skip the file) so a whole-file re-stage cannot commit unstaged work. Do not run whole-repository lint, tests, or a build on every commit.
- **commit-msg:** run Commitlint against the message file. This validates the message format without a full lint or test run.
- **pre-push:** add only focused, fast checks that catch what pre-commit cannot, such as a type check or the unit tests for affected workspaces. Do not make it a second full PR suite.

Hooks improve consistency; they do not make a commit semantically atomic. Atomicity comes from coherent staging and a single-purpose commit. Never bypass a failing hook to land a change; fix the cause or narrow the check's scope correctly.

## Commits and worktrees

A commit is one coherent observable change, carrying its code, the definitions and callers it needs, any migration, and the focused tests for that change, so the intermediate tree stays usable and checkable and `git bisect` can land on it. Do not leave an unused forward definition or a half-wired integration for a later commit; split by observable change, not by file or by layer.

The message follows Conventional Commits: a concise `type(scope): subject`, a short why/how only where it adds something the diff does not show, an optional `Refs #N`, and a `BREAKING CHANGE:` footer when the change breaks a consumer. Do not write a change diary, a generated assistant signature, or a restatement of the pull-request body. Let the native commitlint/hook and the project's existing tests judge the message; do not add subjective message policing on top.

Keep one writer per worktree: a branch or worktree is written by one session at a time, and a second writer stops and reports rather than editing alongside. Before and after delegated parallel work, inspect `git worktree list`, the branches, the owning tasks, and `git status`. When a task completes, times out, is invalidated, or becomes obsolete, remove only its own clean, merged worktrees and merged refs, and prune stale metadata; leave dirty, locked, active, unmerged, or unknown-owner work in place and report where it can be recovered. Never force-delete, run a blanket `git clean`/`git reset`, or force-push a shared branch. Protect the permanent `test` and `main` branches. Reuse native Git commands and pstack's worktree-audit/cleanup guidance rather than a new manager.

## Browser verification

- Keep Playwright available for meaningful UI and user-journey changes. Browser E2E is not part of the unconditional default path for work with no user-visible effect.
- Reuse an already-installed compatible browser and the persistent Playwright cache. Do not download a browser on every run or install one automatically during ordinary verification.
- If browser verification is materially required but no compatible browser is available locally, run it in CI as a fallback. Otherwise record it as not applicable or not run with a concrete reason.
- Do not make all E2E tests optional when a user-facing acceptance criterion explicitly requires them.
