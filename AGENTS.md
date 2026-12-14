# Rill Agent Guide

This file is the authoritative, host-neutral engineering guide for agents working
in Rill. Host-specific entry instructions belong in the host's own instruction
file. The repository map and working flow live in the
[Agent Development Handbook](docs/agent-development.md), and GitHub-facing
operation steps live in [CONTRIBUTING](.github/CONTRIBUTING.md).

## Scope of this guide

This guide keeps durable rules: the authority order, the defect discipline, the
safety boundaries, the rebuild principles, and the engineering rules. It does
not repeat operation steps, which live in the contribution guide, nor package
detail, which lives beside its own code.

## Project boundary

Rill ships an agent engineering workflow as a single Claude Code plugin and the
`rill-compiler` package, which also carries the `rill-quality` binary. Rill is
not an agent execution runtime or a general documentation platform. Do not create
a custom module runtime, registry, plugin manager, service, task database, or
release platform.

The root README is the shared discovery entry point for people and agents. It is
generated from `readme.source.md` through `rill-compiler.json`; edit the source
and run `just readme-build`. Decisions, scope, acceptance, and evidence live in
GitHub issues and pull requests, not in this guide.

## Authority and decisions

When instructions appear to conflict, use this order:

1. The Owner's latest explicit decision and the approved scope of the parent
   GitHub issue.
2. The owning child issue and its accepted changes on GitHub.
3. This guide for durable repository-wide engineering rules.
4. The relevant package, skill, workflow, or reference documentation for local
   detail.

Agents own technical investigation and routine implementation decisions inside
approved scope. Surface unresolved product or architecture choices to the Owner
through the host's native decision mechanism, in Claude Code
`AskUserQuestion`. Proceed independently on routine, reversible engineering
work.

## Collaboration and delivery

GitHub issues, branches, commits, and pull requests are the collaboration
record. Do not create a parallel tracker or status ledger. Keep one native Todo
task per GitHub child issue while it is in flight; it shows live progress and
never replaces the issue.

Branch, worktree, commit, pull request, merge, and cleanup steps are operation,
and they live in [CONTRIBUTING](.github/CONTRIBUTING.md). The rules that govern
them are: one focused branch per issue from the latest `test` tip, one writer
per worktree, no stacked unmerged work, and cleanup immediately after merge.

The Architect reviews the complete integrated `test` branch once, at the parent
gate, and never per child issue. Use `/advisor` for independent review of
ordinary changes.

## Defect discipline

Correctness, security, privacy, reliability, release and recovery, and
required-gate defects block delivery. Everything else is recorded or deferred in
the owning issue and does not hold it open. Rill does not do perfectionist
development, and agents do not loop on non-structural, non-behavioral,
low-impact bugs. Fix a small issue only when the correction is clear and
bounded; record it otherwise and move on.

## Safety and Git

Preserve security, privacy, release integrity, branch protections, required
checks, and unrelated work as required outcomes. Rebuild internal
implementations freely within the approved target architecture; a check that
encodes a superseded design is replaced or removed, while the security, release,
and acceptance guarantees stay effective. Never force-push a shared branch,
reset or delete a protected branch, discard unknown changes, bypass a required
check, or merge development work directly into `main`. Do not publish, release,
deploy, or contact external parties unless the Owner authorized that specific
action. Keep credentials and private data out of commits, logs, and external
requests.

## Rebuild principles

Treat the existing repository as evidence about behavior, threats, and
constraints, not as the template or ceiling for the target architecture. A
migration is rebuild-level: establish a fallback tag on the old state, clear the
old implementation, fully rewrite per the new plan, then remove every remaining
reference. No compatibility layers, wrappers,
aliases, deprecated APIs, or transitional implementations survive unless the
owning issue records an explicit requirement and a removal condition. Green
tests against old behavior are evidence, not a mandate to preserve accidental
behavior.

## Engineering rules

- Prefer maintained upstream tools and native host, Bun, and GitHub features.
  Custom code only for Rill-specific behavior upstream cannot express.
- New code must be type-correct and satisfy the required security controls.
- Every repository carries a mandatory `.editorconfig` as the base formatting
  contract, verified with pinned editorconfig-checker; precise formatters may
  override individual values but the baseline covers everything else.
- Each external tool version has one authoritative source beside its
  enforcement code; CI and `just` read that source rather than duplicating
  versions.
- GitVersion 6 calculates one SemVer for the plugin, compiler and Standard.
  `main` is the trunk. `test` is the final external review gate before `main`.
  `plugin.json` declares the release number and the build adds the development
  counter, so a development build reads `<release>-dev.N`. Only an Owner-pushed
  `vX.Y.Z` tag on `main` can produce a stable build, and that tag must name
  the declared release number. `plugin.json` is the one source version; the
  compiler and Standard manifests mirror it, and `bun scripts/metadata.ts sync`
  regenerates them with the host manifest, Bun lockfile and README badge.
  Every feature change advances the patch with `just version-bump`. Inject the
  computed version only in the staged build and verify those mirrors.
  `just version-check` proves the calculation on a disposable copy.
- Before pushing a PR branch, run `just workflow-prerun` on the committed
  head. It runs actionlint and the PR verification job through act.
