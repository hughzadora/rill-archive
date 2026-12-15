# Agent Development Handbook

This handbook turns the durable rules in [AGENTS.md](../AGENTS.md) into a
working development flow. GitHub owns scope, decisions, acceptance, and
evidence; the handbook explains how to read the repository and how the work is
carried out. Operation steps live in
[CONTRIBUTING](../.github/CONTRIBUTING.md).

## Repository map

| Area                                      | Responsibility                                                        |
| ----------------------------------------- | --------------------------------------------------------------------- |
| `plugins/rill/skills/`                    | User-facing agent workflows, skills, and their local references       |
| `plugins/rill/adapters/`                  | Host-specific mapping for the current full-lifecycle adapter          |
| `packages/rill-compiler/`                 | The compiler package and its binaries                                 |
| `scripts/`                                | Repository checks, release preparation and packaging, metadata        |
| `plugins/rill/evals/`                     | Behavioral eval cases for the plugin, run by the host's own evaluator |
| `.github/`                                | Workflows, Dependabot and collaboration files                         |
| `readme.source.md` + `rill-compiler.json` | README authoring input; the generated README is never edited directly |

## Linux verification and version sources

The private root has no release version. Bun discovers `packages/*`
and `apps/*`.
GitVersion.yml sets the shared target. `plugin.json` is the one source version;
the compiler and Standard manifests mirror it, and `bun scripts/metadata.ts sync`
regenerates them with the host manifest, Bun lockfile and README badge.
Build versions appear in CI and provenance.

`@rill/standard` exports `createStandard`, `ToolchainSchema`, `mandatoryTools` and
inferred types. Pass a private root manifest with a description and explicit
`appMeta` to the factory. Its frozen `APP_SCHEMA` contains only the description,
display name, app code and features. Set conditional features to `false` or
supply the complete feature object. Only API consumers receive path and
package-specific User-Agent helpers. Storage and pagination enable their own
helpers independently. Zod 4 owns these contracts.

The root `package.json` owns `appMeta` and the product description. The exact
workspace Standard comes from the same commit and its checked lockfile entry.
`src/manifest.ts` ingests manifests; use `src/index.ts` for `APP_SCHEMA`, API
paths and release-unit-specific versions and User-Agents. Oxlint rejects
static, dynamic and CommonJS imports of package manifests.

After changing metadata run `just metadata-sync`, then `just metadata-check`.
The latter compares without writing; no build hook rewrites source. Sync
preserves package versions and derives the plugin, marketplace and CLI maps.
`just pins` checks the actual pinned inventory against the Standard baseline.

`just api` starts the private Bun API on loopback (default port 3000; set
`PORT` to override) and prints the OpenAPI discovery URL. Under the configured
prefix, `/health` and `/ready` report liveness and startup readiness. `/metadata`
returns public identity; `?include=tools` adds the Standard baseline, not local
dependencies or versions. `/openapi.json` uses relative paths and lists the
prefix once in `servers`. The contract version belongs to `apps/api/src/app.ts`,
not to a release unit. The API Zod dependency mirrors the Standard pin.

`just secrets` runs pinned Gitleaks over Git history and the work tree with
redacted output and fails on any finding. `just shell` runs pinned ShellCheck
over tracked and unignored shell scripts. `just editorconfig` verifies every
tracked file against the mandatory `.editorconfig` baseline with pinned
editorconfig-checker. The release-binary tools run through
`toolchain/tool.sh`: it uses a PATH binary when its version matches and
otherwise fetches the checksum-pinned archive once into
`~/.cache/rill-toolchain`. uv runs the same way, so every recipe uses the
pinned uv whatever version PATH carries. CI installs uv and just with
maintained upstream actions; the other tools use the same cached fetch, so no
recipe repeats a URL, checksum or extraction step.

- `.bun-version` pins Bun for bootstrap and commit-derived packaging. Root
  `packageManager` is a checked mirror for Turbo, not a second authority.
  Root `package.json` pins JS tools with exact devDependencies. Bun installs
  from `bun.lock`. No Node runtime is needed.
- `toolchain/versions.json` pins uv, managed Python, just, rumdl, Typos, Tombi,
  Ruff and the host CLI. `packages/rill-compiler/quality/versions.json` owns
  Semgrep and oasdiff, including the Linux archive checksum.
- `just install` and `just check` are the local and CI entry points. See
  [bootstrap instructions](../.github/CONTRIBUTING.md). Lefthook enforces
  staged Oxlint and Oxfmt checks and commitlint; CI additionally runs
  `just commits <base> <head>` on the PR range.
- `just typecheck` runs tsrs for root sources and delegates workspace checks
  to Turbo. `just test` runs the repository and hook suites, verifies
  oasdiff, then runs the package graph with Semgrep and required OpenAPI
  comparisons. Turbo caches no-emit typechecks and the Standard tsdown build.
  `just build` emits ESM and declarations in `packages/standard/dist`.
  Tests always run, including independent rebuilds, byte comparison with the
  workspace archive and a clean external Bun install. `just standard-pack <path>`
  writes that archive. Compiler ships Bun TypeScript.
- Repository gates include Oxlint, Oxfmt, dependency-cruiser, Knip, rumdl,
  Typos, Tombi (including hidden TOML), and uv-managed Ruff when Python
  files exist. Knip cannot infer the three binaries invoked only by just;
  the root exclusions name those dependencies, not source files.
- `just semgrep` checks first-party sources including tests with the shipped
  rules, then runs the full public `p/default` pack with metrics disabled.
  Three Pro-only module matchers cannot run on the community engine; their
  exact IDs are listed in the recipe. Recheck them on scanner or ruleset
  upgrades and remove exclusions as soon as the community engine can run
  them. The package suite verifies all eight
  bundled rules with positive and negative examples. Neither scan is cached.
- `just check` also enforces README drift, release mirrors and strict host
  validation for the marketplace and plugin. CodeQL remains an independent
  required check.

## Work intake and scope

The Rill workflow is intent to approved design to delivery. Classify the request
first: a fully specified, low-risk, bounded change proceeds without
brainstorming, while ambiguous or consequential intent enters discovery.

1. Read the parent issue and the owning child issue completely. The parent owns
   program-level decisions and final acceptance; the child owns the current
   unit's scope and observable acceptance.
2. Inspect the repository, issues, code, docs, constraints, and tools before
   asking anything. Never ask the Owner for context that already exists.
3. Clarify intent, then grill the design for assumptions, feasibility,
   dependencies, risk, cost, and maintenance.
4. Present the viable approaches with one recommendation and obtain explicit
   design approval before non-trivial implementation.
5. Produce the design or spec under `docs/specs/`, then the phased plan and one
   GitHub issue per unit with its native blocked-by dependencies.
6. Check the latest `test` SHA, branch protections, CI status, and worktree
   state before editing.
7. Use the session's native Todo task for visible progress, one per GitHub
   child issue.
8. Surface unresolved product or architecture choices through the host's
   native decision mechanism. Routine technical choices are the agent's
   responsibility.
9. Keep a change within the owning issue. New work needs a new linked issue
   and branch, not a silently widened scope.

## Branch, worktree, and integration lifecycle

The operation steps, commit conventions, pull request contents, and post-merge
cleanup are in [CONTRIBUTING](../.github/CONTRIBUTING.md). The rules that
govern them:

- One focused branch per issue, cut from the latest `origin/test`. One writer
  per worktree; concurrent tasks get their own worktrees.
- Merge after the issue's required checks pass, then clean up the worktree and
  the branch immediately, with `just tidy` for the sweep.
- `just tidy` decides landed work with `git merge-base --is-ancestor` and, for
  a branch that landed as a squash commit, `git cherry <base> <branch>`
  (default base `origin/test`). A squash-merged branch is never an ancestor of
  the base, so ancestry alone would keep every landed branch. It keeps dirty,
  detached, unlanded and protected worktrees, the audited root and the invoking
  checkout. It removes clean landed worktrees and uses `git branch -D` only
  after rechecking landing and worktree occupancy.
- A clean `git worktree list` and `git branch` are part of completing a phase,
  not housekeeping to defer.
- Start the next issue from the fresh `test` tip.

## Review responsibilities

| Reviewer           | Responsibility                                                                                   | When                                                  |
| ------------------ | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------- |
| Implementing agent | Research, implementation, checks, issue and PR evidence                                          | Every change                                          |
| Local `/advisor`   | Independent code review, bounded defect classification                                           | Per change                                            |
| Architect          | Parent-level architecture, contracts, the complete integrated `test` branch, promotion readiness | Once at the parent gate; never per child issue        |
| Owner              | Product direction, scope, acceptance                                                             | Through the native decision mechanism when unresolved |

## Defect handling

Classify before fixing. Correctness, security, privacy, reliability,
release and recovery, and required-gate defects block the change.
Non-structural, non-behavioral, low-impact findings are recorded in the owning
issue, or fixed only when the correction is clear and bounded, and the work
moves on. There is no unbounded repair loop, no reopening a phase for polish, and
no escalating every small issue upward.

## Rebuild-level migrations

When migrating or replacing a subsystem:

1. Establish the fallback tag on the old state, for example
   `fallback/<area>-<date>`, so recovery is always possible. The tag is the
   recovery path, not a copy kept in the tree.
2. Clear the old implementation, its tests, configuration, and documentation in
   one delivery. Read old code from the tag when it is needed as reference.
3. Fully rewrite per the approved target architecture and current acceptance. The
   original code constrains outcomes, not structure. Compatibility layers,
   wrappers, aliases, deprecated APIs, and transitional shims do not survive; if
   temporary retention is unavoidable, the owning issue records the requirement
   and its removal condition.
4. Remove every remaining reference: old paths, symbols, flags, and documents
   are deleted in the same delivery, every caller is migrated, and the new
   design is proven by tests for its own contracts.

## Evals

Behavioral evaluation is a case suite under `plugins/rill/evals/`, run by the
host's own `claude plugin eval`: each case states its prompt, the tools it may
use and its graders, and the runner scores the outcome. The suite is not part
of `just check`, because it needs a signed-in account, network access and a
budget. `just evals` runs it; the tool must name a model, because the routing
names this host serves are not the ones a plugin ships with.

The workflow smoke test is `scripts/smoke-workflow.sh`. It drives a real
interactive Claude Code session in a pty with a throwaway workspace and config
directory, because `claude plugin eval` and `claude -p` never offer
`AskUserQuestion`. It proves that a material decision opens the native question
dialog and that routine facts and trivial bounded changes do not. Like the
model-backed evals, it needs a signed-in account and network access and is run
by hand, not in `just check`.

## Releasing

`main` is the trunk. `test` is the final external review gate. Run `just version`
in a full clone. PRs simulate the integrated `test` tree.

The release number is declared once, in `plugin.json`. `scripts/version.sh`
reads it from the target commit and injects it into the disposable copy it
calculates in, as GitVersion's `next-version`, so no other file carries a
version literal. `GitVersion.yml` ignores commits and tags from before the
restart, so the calculation has no earlier history to seed it, and GitVersion
counts the commits on the current target from there. A development build
therefore reads `<release>-dev.N`.

Every feature change advances the patch with `just version-bump`, which
rewrites the manifest and regenerates the compiler and Standard manifests, the
host plugin manifest, the Bun lockfile and the README badge. A stable release
is an Owner-pushed `vX.Y.Z` tag on `main` that names the declared release
number; a tag that names another version is refused.

The restart point is a fixed wall-clock cutoff, so the calculation has no
history before it. Re-running the version workflow on an older commit fails
with `No commits found on the current branch`; stable tags are always placed on
newer commits, so the release path is unaffected.

`just version-check` proves the calculation on a disposable copy without
touching project tags.

Run `just release-package <full-sha> <new-directory>` to stage and verify
all three archives. Development builds are disposable. Before a stable tag,
run `just release-preview <full-sha> <new-directory>` for the proposed stable
checksums only. The ledger starts empty and each stable release appends its own
three lines to `release/SHA256SUMS`; review the diff through `test`. CI compares
the previous ledger entry by entry: an entry that stays must keep its bytes, and
a new line is expected only for a stable release. The stable build verifies
every recorded identity against identical bytes. Only a matching `vX.Y.Z` push
on `main` history can export stable archives.
Verify `SHA256SUMS` inside the output directory and retain `provenance.json`.
Use the historical checkout to recover earlier batches.

## Promoting `test` to `main`

Publication stays disabled during the rebuild: `release.yml` refuses every
dispatch. Promotion is open, and the `promotion-guard` workflow is its required
check on a pull request into `main`.

A promotion is accepted only when all of the following hold:

- The pull request is from `test` in this repository, not a fork or a task
  branch, and its head is the exact accepted commit.
- The required checks (`verify`, `analyze (javascript-typescript)`) are green on
  that head SHA.
- An annotated `acceptance/<sha>` tag targets that head and names its tree, its
  version and one evidence URL. Independent review creates the tag after
  reviewing the integrated `test` branch; the guard validates the record's shape
  and cannot vouch for the evidence itself.
- The evidence URL answers an unauthenticated request.
- The `legacy/pre-rebuild-*` boundary commit is an ancestor of the promoted
  commit, so the promotion carries the rebuilt history.
- The current `main` tip is already contained in the promoted head, so the
  promotion is a clean merge of `test` into `main` and not a divergent history,
  and the two trees differ.

The guard does not compare versions. Numbering restarted at `0.0.x` on the
Owner's decision, so a candidate is not "newer" than the last tag on `main`;
the rebuilt-history requirement carries the guarantee the comparison used to.
