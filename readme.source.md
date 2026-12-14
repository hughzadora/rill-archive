# Rill

<p align="center">
  <img src="plugins/rill/.claude-plugin/icon.png" width="80" height="80" alt="Rill logo" />
</p>

<p align="center">A Claude Code skill for scoping, verifying, and delivering software changes.</p>

<p align="center">
{{rill:badges}}
</p>

[Why Rill](#why-rill) · [Install](#install) · [Try it](#try-it) ·
[Use cases](#use-cases) · [How it works](#how-it-works) ·
[Tools](#tools) · [Development](#development) ·
[Security and privacy](#security-and-privacy) ·
[License and community](#license-and-community)

## Why Rill

A passing local test can give the wrong answer if it ran on a different
commit from the one under review. Rill guides the agent to identify the
expected behavior, run the repository's checks, and tie the evidence to the
candidate it delivers.

## Install

Use Claude Code to install Rill and invoke `/rill:rill` in a repository.

<details open>
<summary>Claude Code installation and maintenance</summary>

Register the public marketplace and install the plugin from your terminal.

```sh
claude plugin marketplace add hughzadora/rill
claude plugin install rill@rill
```

Start a new Claude Code session. Run `claude plugin list` to check that Rill
is enabled and `claude plugin details rill@rill` to inspect its components.

Refresh the marketplace before updating, then restart Claude Code.

```sh
claude plugin marketplace update rill
claude plugin update rill@rill
```

Remove the plugin with `claude plugin uninstall rill@rill`. To recover a
broken installation, uninstall it and repeat the install command.

</details>

## Try it

In a Claude Code session at the root of a repository, enter `/rill:rill`
and give the agent a small, verifiable task.

> Read the repository instructions and find how to run its tests. Run the
> smallest relevant check for the change I describe and report what it
> proves. Ask before editing files or pushing a branch.

## Use cases

- Reproduce a bug before changing the code and verify the behavior after.
- Check a branch against an issue's acceptance criteria before opening a PR.
- Run repository gates and package smoke tests on the exact candidate.

## How it works

Rill's [skill][skill] turns an intent into an approved design before
non-trivial work starts. It classifies the request, inspects the repository
before asking anything, clarifies the intent, grills the design, and presents
the viable approaches with one recommendation. Non-trivial implementation waits
for explicit design approval, then the approved design becomes a spec, a
phased plan, GitHub issues with native dependencies, and one native Todo task
per in-flight issue. Trivial bounded changes skip the discovery steps.

The [Claude Code adapter][adapter] uses the host's native tools for material
questions, progress tracking, and independent review when available. Routine
facts and technical choices stay with the agent.

<details>
<summary>Policy and verification</summary>

The [engineering policy][policy] describes what to preserve, when to ask
for authorization, and how to check a change. The repository supplies the
actual commands and Git rules. Record the exact candidate and observable
results in the owning issue or PR.

</details>

## Tools

| Component                 | Role                                                                                                                        |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Rill plugin               | Installs the engineering skill and its Claude Code adapter.                                                                 |
| [pstack][pstack]          | Upstream engineering guidance. Install it separately if you want to use its skills.                                         |
| [Rill Starter][starter]   | A separate web starter template built on TanStack Start and Turborepo.                                                      |
| [rill-compiler][compiler] | Builds and checks READMEs from Markdown. Its tarball also provides `rill-quality` for repository scans and contract checks. |

GitVersion assigns one version to the plugin, compiler and Standard.
`plugin.json` declares the release number and the build adds the development
counter, so `just version` reports `<release>-dev.N`. Every feature change
advances the patch with `just version-bump`. Stable builds require an Owner
tag that names the declared release number.

Download versioned compiler tarballs and their checksums from
[GitHub Releases][releases].

## Development

Full validation runs on Linux. Bootstrap Bun from [.bun-version](.bun-version)
and uv and just from [toolchain/versions.json][versions].
The [CI workflow][ci] uses the same tasks and the [compiler's tool manifest][quality-versions]
for Semgrep and the checksum-verified OpenAPI comparator.

```sh
just install
just check
```

The full contributor workflow — setup, branch and worktree lifecycle, pull
request evidence, and cleanup — lives in [CONTRIBUTING][contributing].

Edit [readme.source.md](readme.source.md) and run `just readme-build` to
regenerate this README. `just readme-check` compares the generated bytes
without writing to disk. The [evaluation guide][evals] covers the separate
model-backed runner.

<details>
<summary>Preview your checkout in Claude Code</summary>

Use a fresh Claude Code profile so the local marketplace and the public
marketplace can both keep the name `rill`. Run these commands at the root
of your checkout in a POSIX shell.

```sh
export CLAUDE_CONFIG_DIR="$(mktemp -d)"
claude plugin marketplace add "$PWD"
claude plugin install rill@rill
claude plugin list
claude
```

Invoke `/rill:rill`. To return to your usual profile after exiting Claude
Code, run `unset CLAUDE_CONFIG_DIR` in that shell.

</details>

## Security and privacy

Claude Code controls tool permissions and its model connections. The Rill
plugin supplies skill text and policy and cannot grant itself permissions.
The compiler builds and checks locally with no server or telemetry, the eval
runner uses a local Bubblewrap sandbox, and Rill adds no network calls of its
own. The CI badge and other Shields images load from Shields.io when GitHub
renders the page.

Report vulnerabilities through [GitHub private reporting][security]. The
[security policy][security-policy] describes the trust model, network
activity, and scope.

## License and community

Rill is available under the [MIT license](LICENSE). See the [upstream
attribution register][attribution] for pstack. Use [GitHub Issues][issues]
for bugs and proposals.

[adapter]: plugins/rill/adapters/claude-code.md
[attribution]: plugins/rill/skills/rill-heritage/references/register.json
[ci]: .github/workflows/ci.yml
[compiler]: packages/rill-compiler/readme.source.md
[contributing]: .github/CONTRIBUTING.md
[evals]: evals/README.md
[issues]: https://github.com/hughzadora/rill/issues
[policy]: plugins/rill/skills/rill/references/engineering.md
[pstack]: https://github.com/cursor/plugins/tree/main/pstack
[quality-versions]: packages/rill-compiler/quality/versions.json
[releases]: https://github.com/hughzadora/rill/releases
[security]: https://github.com/hughzadora/rill/security/advisories/new
[security-policy]: .github/SECURITY.md
[skill]: plugins/rill/skills/rill/SKILL.md
[starter]: https://github.com/hughzadora/rill-starter
[versions]: toolchain/versions.json
