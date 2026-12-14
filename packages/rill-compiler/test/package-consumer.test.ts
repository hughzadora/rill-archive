import { expect, test } from "bun:test";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

const packageRoot = resolve(import.meta.dir, "..");
const packageJson = JSON.parse(await Bun.file(join(packageRoot, "package.json")).text()) as {
  version: string;
};
const packageVersion = packageJson.version;
const semgrepVersion = JSON.parse(await Bun.file(join(packageRoot, "quality/versions.json")).text())
  .semgrep as string;
const run = (args: string[], cwd: string) =>
  spawnSync("bun", args, { cwd, encoding: "utf8", timeout: 120_000 });

test("packed consumer gets the public API and both CLI binaries only", () => {
  const temporary = mkdtempSync(join(tmpdir(), "rill-compiler-consumer-"));
  const consumer = join(temporary, "consumer");
  try {
    const packed = run(
      [`--cwd=${packageRoot}`, "pm", "pack", "--destination", temporary, "--quiet"],
      packageRoot,
    );
    expect(packed.status).toBe(0);
    const tarball = join(temporary, `rill-compiler-${packageVersion}.tgz`);
    expect(existsSync(tarball)).toBe(true);

    mkdirSync(consumer);
    writeFileSync(
      join(consumer, "package.json"),
      JSON.stringify({ name: "consumer", version: "1.2.3", private: true }),
    );
    const install = run(["add", tarball], consumer);
    expect(install.status).toBe(0);

    const publicImport = run(
      [
        "-e",
        'import("rill-compiler").then((pkg) => { if (typeof pkg.readInput !== "function") process.exit(1) })',
      ],
      consumer,
    );
    expect(publicImport.status).toBe(0);
    const schemaImport = run(
      [
        "-e",
        'import("rill-compiler/schema").then((schema) => { if (typeof schema.$id !== "string") process.exit(1) })',
      ],
      consumer,
    );
    expect(schemaImport.status).toBe(0);
    const privateImport = run(["-e", 'import("rill-compiler/src/index.ts")'], consumer);
    expect(privateImport.status).not.toBe(0);

    cpSync(
      join(packageRoot, "fixtures/library/rill-compiler.json"),
      join(consumer, "rill-compiler.json"),
    );
    cpSync(
      join(packageRoot, "fixtures/library/readme.source.md"),
      join(consumer, "readme.source.md"),
    );
    writeFileSync(join(consumer, "LICENSE"), "MIT\n");
    const compiler = join(consumer, "node_modules/.bin/rill-compiler");
    for (const subcommand of ["build", "check"]) {
      const result = run(
        [compiler, subcommand, "--config", "rill-compiler.json", "--root", consumer],
        consumer,
      );
      expect(result.stderr).toBe("");
      expect(result.status).toBe(0);
    }

    const readme = readFileSync(join(consumer, "README.md"), "utf8");
    expect(readme).toContain("# Atelier");
    expect(readme).toContain("https://img.shields.io/badge/version-1.2.3-blue");

    mkdirSync(join(consumer, "src"));
    writeFileSync(join(consumer, ".gitignore"), "node_modules/\n");
    writeFileSync(join(consumer, "src/app.ts"), "export const ok = true;\n");
    const git = spawnSync("git", ["init", "--quiet"], { cwd: consumer, encoding: "utf8" });
    expect(git.status).toBe(0);
    const fakeSemgrep = join(temporary, "semgrep");
    writeFileSync(
      fakeSemgrep,
      `#!/bin/sh
out=""
prev=""
for arg in "$@"; do
  if [ "$prev" = "--output" ]; then out="$arg"; fi
  prev="$arg"
done
if [ "$1" = "--version" ]; then exit 0; fi
printf '{"version":"${semgrepVersion}","results":[],"errors":[],"paths":{"scanned":["src/app.ts"]},"skipped_rules":[]}' > "$out"
`,
    );
    chmodSync(fakeSemgrep, 0o700);
    const quality = join(consumer, "node_modules/.bin/rill-quality");
    const rules = run([quality, "rules", "--root", consumer, "--command", fakeSemgrep], consumer);
    if (rules.status !== 0) throw new Error(`rill-quality failed: ${rules.stderr}${rules.stdout}`);

    writeFileSync(join(consumer, "sdk.json"), JSON.stringify({ properties: {} }));
    writeFileSync(
      join(consumer, "contracts.json"),
      JSON.stringify({ schema_version: 1, sdk: { previous: "sdk.json", current: "sdk.json" } }),
    );
    const contracts = run([quality, "contracts", "--config", "contracts.json", "--json"], consumer);
    expect(contracts.stderr).toBe("");
    expect(contracts.status).toBe(0);
    expect(JSON.parse(contracts.stdout)).toMatchObject({ ok: true });

    const invalid = run([quality, "contracts", "--config", "missing.json", "--json"], consumer);
    expect(invalid.status).toBe(1);
    expect(JSON.parse(invalid.stdout)).toMatchObject({
      ok: false,
      findings: [{ gate: "contracts", ok: false, message: expect.stringContaining("unreadable") }],
    });
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
});
