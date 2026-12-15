import { expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { workspaces } from "../src/layout";

const ROOT = process.cwd();

function cruise(root: string, source: string, include: string) {
  const config = join(ROOT, ".dependency-cruiser.cjs");
  return spawnSync(
    process.execPath,
    [
      join(ROOT, "node_modules/.bin/depcruise"),
      "--config",
      config,
      "--validate",
      config,
      "--include-only",
      include,
      source,
    ],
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

test("repository consumers must use the compiler package exports", () => {
  const root = mkdtempSync(join(tmpdir(), "rill-package-boundary-"));
  const source = join(root, "src");
  const compiler = join(root, workspaces.compiler);
  const include = `^(src|${workspaces.compiler}/src)/`;
  try {
    mkdirSync(source);
    mkdirSync(join(compiler, "src"), { recursive: true });
    mkdirSync(join(root, "node_modules"));
    symlinkSync(compiler, join(root, "node_modules/rill-compiler"), "junction");
    writeFileSync(
      join(root, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: {
          paths: { "@compiler-internal": [`./${workspaces.compiler}/src/index.ts`] },
        },
      }),
    );
    writeFileSync(
      join(compiler, "package.json"),
      JSON.stringify({ name: "rill-compiler", exports: { ".": "./src/index.ts" } }),
    );
    writeFileSync(join(compiler, "src/index.ts"), "export const api = true;\n");

    const entry = join(source, "index.ts");
    writeFileSync(entry, 'import "rill-compiler";\n');
    const publicImport = cruise(root, source, include);
    expect(publicImport.error).toBeUndefined();
    expect(publicImport.status).toBe(0);
    expect(publicImport.stdout).toContain("2 modules");

    for (const path of [`../${workspaces.compiler}/src/index`, "@compiler-internal"]) {
      writeFileSync(entry, `import "${path}";\n`);
      const privateImport = cruise(root, source, include);
      const output = privateImport.stdout + privateImport.stderr;
      expect(privateImport.error).toBeUndefined();
      expect(privateImport.status).not.toBe(0);
      expect(output).toContain("no-private-compiler-package-imports");
      expect(output).toContain(`${workspaces.compiler}/src/index.ts`);
    }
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
