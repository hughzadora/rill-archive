# Deterministic evaluator

Run one fixed local fixture with bubblewrap:

```sh
bun run eval -- input.json
```

The input is one JSON object with a fixture name and optional redaction values:

```json
{ "fixture": "success", "secrets": ["value-to-redact"] }
```

Supported fixtures are `success`, `failure`, `failureOne`, `unexpected`,
`contaminatingFailure`, `directory`, and `symlink`.
The command prints one JSON report. It exits with the fixture status when the
fixture ran. A nonzero fixture status takes precedence over contamination in
the CLI exit code. The report still marks the run as contaminated.

The evaluator probes bubblewrap before it launches a fixture. It uses
`--unshare-all`, `--die-with-parent`, and `--clearenv`. The sandbox mounts
system runtime paths read-only, creates a temporary `/tmp`, and bind mounts
the fresh fixture workspace as the only writable host path. The fixture
receives only `PATH`, `HOME`, `LANG`, and `REPORT_SECRET`. The runner's host
environment is reduced to `PATH` and `LC_ALL`.

After the process exits, the runner scans the workspace with `lstat`. It rejects
symlinks and undeclared files. It redacts report strings, diagnostics, and
artifact names before JSON serialization.

Run the deterministic behavior tests with:

```sh
bun test evals/runner/run.test.ts
```

Bubblewrap must be installed and permit user namespaces. The evaluator fails
closed when its namespace and mount probe fails.
