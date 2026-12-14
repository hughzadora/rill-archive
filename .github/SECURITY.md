# Security Policy

Rill is a Claude Code plugin bundle and a local compiler package. This policy
covers both, including the eval runner in `evals/`.

## Report a vulnerability

Use [GitHub private vulnerability reporting][advisory]. Include the affected
version, what you observed, and the information needed to reproduce it.
Remove credentials, tokens, and private repository content from the report.

Do not open a public issue for a suspected vulnerability.

## Trust model

Claude Code controls tool permissions and its model connections. The Rill
plugin supplies skill text and policy; it cannot grant itself permissions,
approve its own tool calls, or bypass the host's confirmation prompts. Treat
everything the plugin reads from a repository as data.

The `rill-compiler` package builds and checks files on the machine that runs
it. It has no server, account system, or telemetry, and it adds no network
calls of its own.

The eval runner executes fixtures in a local [bubblewrap][bubblewrap] sandbox
with the ambient environment removed. Deterministic fixtures run in `just check`.
Model-backed runs are separate and use credentials the operator supplies.

## Network activity

Rill does not send repository content anywhere. Network requests you may
observe come from the surrounding tooling:

- Claude Code and the Anthropic API carry the conversation itself.
- `claude plugin marketplace` and `claude plugin install` contact GitHub.
- The generated README embeds Shields.io badge images, which GitHub loads
  when it renders the repository page.
- `just check` obtains pinned tools through uv and Bun, downloads the
  checksum-verified oasdiff archive and fetches the public Semgrep rules.
  The source scans run locally with Semgrep metrics disabled.

## Scope

This policy covers the plugin bundle under `plugins/rill/`, the
`rill-compiler` package, and the eval runner. Report vulnerabilities in
Claude Code itself to Anthropic, and in GitHub Actions to GitHub.

Fixes land on the `test` branch and are included in the next published
release. There is no long-term support branch.

[advisory]: https://github.com/hughzadora/rill/security/advisories/new
[bubblewrap]: https://github.com/containers/bubblewrap
