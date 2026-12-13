import { expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = process.cwd();

test("dependency rules detect cycles with the repository configuration", () => {
  const root = mkdtempSync(join(tmpdir(), "rill-boundary-"));
  const source = join(root, "src");
  mkdirSync(source);
  writeFileSync(join(root, "tsconfig.json"), JSON.stringify({ compilerOptions: {} }));
  writeFileSync(join(source, "a.ts"), 'import "./b";\n');
  writeFileSync(join(source, "b.ts"), 'import "./a";\n');
  try {
    const config = join(ROOT, ".dependency-cruiser.cjs");
    const result = spawnSync(
      join(ROOT, "node_modules/.bin/depcruise"),
      ["--config", config, "--validate", config, "--include-only", "^src/", source],
      { cwd: root, encoding: "utf8" },
    );
    expect(result.error).toBeUndefined();
    expect(result.status).not.toBe(0);
    expect(result.stdout + result.stderr).toContain("no-circular-dependencies");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
