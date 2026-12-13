import { expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = process.cwd();

function cruise(root: string, source: string, include: string) {
  const config = join(ROOT, ".dependency-cruiser.cjs");
  return spawnSync(
    join(ROOT, "node_modules/.bin/depcruise"),
    ["--config", config, "--validate", config, "--include-only", include, source],
    { cwd: root, encoding: "utf8" },
  );
}

test("production modules cannot import test or script modules", () => {
  const root = mkdtempSync(join(tmpdir(), "rill-boundary-"));
  const source = join(root, "src");
  const testFiles = join(root, "test");
  mkdirSync(source);
  mkdirSync(testFiles);
  writeFileSync(join(root, "tsconfig.json"), JSON.stringify({ compilerOptions: {} }));
  writeFileSync(join(testFiles, "helper.ts"), "export const helper = true;\n");
  writeFileSync(join(source, "index.ts"), 'import "../test/helper";\n');
  try {
    const result = cruise(root, source, "^(src|test)/");
    const output = result.stdout + result.stderr;
    expect(result.error).toBeUndefined();
    expect(result.status).not.toBe(0);
    expect(output).toContain("no-production-imports-from-tests-or-scripts");
    expect(output).toContain("src/index.ts");
    expect(output).toContain("test/helper.ts");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("dependency boundary permits test modules to import production modules", () => {
  const root = mkdtempSync(join(tmpdir(), "rill-boundary-"));
  const source = join(root, "src");
  const testFiles = join(root, "test");
  mkdirSync(source);
  mkdirSync(testFiles);
  writeFileSync(join(root, "tsconfig.json"), JSON.stringify({ compilerOptions: {} }));
  writeFileSync(join(source, "helper.ts"), "export const helper = true;\n");
  writeFileSync(join(testFiles, "index.ts"), 'import "../src/helper";\n');
  try {
    const result = cruise(root, testFiles, "^(src|test)/");
    expect(result.error).toBeUndefined();
    expect(result.status).toBe(0);
    expect(result.stdout + result.stderr).not.toContain(
      "no-production-imports-from-tests-or-scripts",
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("dependency rules detect cycles with the repository configuration", () => {
  const root = mkdtempSync(join(tmpdir(), "rill-boundary-"));
  const source = join(root, "src");
  mkdirSync(source);
  writeFileSync(join(root, "tsconfig.json"), JSON.stringify({ compilerOptions: {} }));
  writeFileSync(join(source, "a.ts"), 'import "./b";\n');
  writeFileSync(join(source, "b.ts"), 'import "./a";\n');
  try {
    const result = cruise(root, source, "^src/");
    expect(result.error).toBeUndefined();
    expect(result.status).not.toBe(0);
    expect(result.stdout + result.stderr).toContain("no-circular-dependencies");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
