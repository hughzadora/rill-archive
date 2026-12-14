# rill-compiler

{{rill:badges}}

`rill-compiler` builds and checks a README from Markdown you maintain. The
same package includes `rill-quality` for repository scans and OpenAPI, CLI,
and SDK contract checks.

## Install

Download a versioned `rill-compiler-<version>.tgz` from [Rill
Releases](https://github.com/hughzadora/rill/releases). Verify its SHA-256
against the release's `SHA256SUMS`, then install the tarball with Bun.

```sh
bun add -d ./rill-compiler-<version>.tgz
```

## Build and check a README

Create `rill-compiler.json` using the [input
schema](src/schema/input.schema.json).

```json
{
  "schema_version": 3,
  "source": "readme.source.md",
  "repository": "owner/project",
  "version_source": "package.json",
  "badges": { "version": true }
}
```

Write `readme.source.md` in the project root. Keep headings, tables, images,
and HTML in the Markdown source. Use &#123;{rill:version}} for the version
from the configured JSON manifest and &#123;{rill:badges}} for the configured
badge row.

```sh
bun run rill-compiler build --config rill-compiler.json
bun run rill-compiler check --config rill-compiler.json
```

Run `build` after editing the source. Run `check` in CI to detect drift.
`--root` selects the directory for input references and the generated
`README.md`. `--verify-remote` verifies that the project's GitHub origin
matches `repository`.

## License

[MIT](LICENSE)
