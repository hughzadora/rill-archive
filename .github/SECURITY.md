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

## Brainstorming visual companion

The brainstorming skill can start an optional local HTTP/WebSocket server
(`scripts/server.cjs`, launched by `scripts/start-server.sh`) that shows
design mockups in your browser. Its threat model:

- It binds to `127.0.0.1` by default. A non-loopback bind is refused unless
  you pass `--allow-remote`, which is meant only for an explicit user
  decision to expose it; the script prints an exposure warning when you do.
- Every HTTP request and WebSocket upgrade must carry a per-session random
  256-bit key, delivered as `?key=` on the URL and mirrored into an
  `HttpOnly` cookie. Requests without it get `403`; WebSocket upgrades
  without it are dropped.
- WebSocket upgrades with a cross-origin `Origin` header are rejected, which
  blocks other local pages from connecting.
- Session state lives in `.rill/brainstorm/` (or `/tmp`), written with
  owner-only permissions (`umask 077`, mode `0600`); `server-info` and the
  log embed the key, so they stay owner-only too.
- The server exits on idle timeout, when its owner process dies, and via
  `stop-server.sh`, which verifies the server instance id before signaling.
- It makes no outbound network requests. All traffic stays on the loopback
  interface (or the interface you explicitly chose).

## Scope

This policy covers the plugin bundle under `plugins/rill/`, the
`rill-compiler` package, and the eval runner. Report vulnerabilities in
Claude Code itself to Anthropic, and in GitHub Actions to GitHub.

Fixes land on the `test` branch and are included in the next published
release. There is no long-term support branch.

[advisory]: https://github.com/hughzadora/rill/security/advisories/new
[bubblewrap]: https://github.com/containers/bubblewrap
