import { expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = process.cwd();

function runOxlint(source: string) {
  const root = mkdtempSync(join(tmpdir(), "rill-complexity-"));
  const file = join(root, "fixture.ts");
  writeFileSync(file, source);
  try {
    return spawnSync(
      process.execPath,
      [join(ROOT, "node_modules/.bin/oxlint"), "-c", join(ROOT, ".oxlintrc.json"), file],
      { cwd: root, encoding: "utf8" },
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("complexity rule accepts a function at the configured limit", () => {
  const result = runOxlint(`export function choose(value: number) {
  if (value === 0) return 0;
  if (value === 1) return 1;
  if (value === 2) return 2;
  if (value === 3) return 3;
  if (value === 4) return 4;
  if (value === 5) return 5;
  if (value === 6) return 6;
  if (value === 7) return 7;
  if (value === 8) return 8;
  return 9;
}
`);
  expect(result.error).toBeUndefined();
  expect(result.status).toBe(0);
  expect(result.stdout + result.stderr).not.toContain("eslint(complexity)");
});

test("complexity rule rejects a function above the configured limit", () => {
  const result = runOxlint(`export function choose(value: number) {
  if (value === 0) return 0;
  if (value === 1) return 1;
  if (value === 2) return 2;
  if (value === 3) return 3;
  if (value === 4) return 4;
  if (value === 5) return 5;
  if (value === 6) return 6;
  if (value === 7) return 7;
  if (value === 8) return 8;
  if (value === 9) return 9;
  return 10;
}
`);
  expect(result.error).toBeUndefined();
  expect(result.status).not.toBe(0);
  expect(result.stdout + result.stderr).toContain("eslint(complexity)");
});

test("Knip reports an unused source file with the repository config", () => {
  const root = mkdtempSync(join(tmpdir(), "rill-knip-"));
  const source = join(root, "src");
  mkdirSync(source);
  writeFileSync(join(root, "package.json"), JSON.stringify({ name: "fixture", type: "module" }));
  writeFileSync(join(root, "knip.json"), readFileSync(join(ROOT, "knip.json"), "utf8"));
  writeFileSync(join(source, "index.ts"), "export const used = true;\n");
  writeFileSync(join(source, "orphan.ts"), "export const orphan = true;\n");
  try {
    const result = spawnSync(process.execPath, [join(ROOT, "node_modules/.bin/knip")], {
      cwd: root,
      encoding: "utf8",
    });
    expect(result.error).toBeUndefined();
    expect(result.status).toBe(1);
    expect(result.stdout + result.stderr).toContain("Unused files (1)");
    expect(result.stdout + result.stderr).toContain("src/orphan.ts");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("Oxlint rejects direct root and nested manifest access", () => {
  for (const source of [
    'import "../package.json";',
    'export * from "../../packages/unit/package.json";',
    'await import("./nested/package.json");',
    'require("./package.json");',
  ]) {
    const result = runOxlint(source);
    expect(result.status).toBe(1);
    expect(result.stdout + result.stderr).toMatch(/no-(restricted|require)-imports/);
  }
  expect(runOxlint('import "./data.json";').status).toBe(0);
});
