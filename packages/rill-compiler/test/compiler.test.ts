import { afterEach, expect, test } from "bun:test";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { check, compile, loadSchema, readInput, validateInput, writeOutputs } from "../src/index";
import type { OutputFile, ProjectInput } from "../src/types";

const packageRoot = resolve(import.meta.dir, "..");
const input: ProjectInput = {
  schema_version: 3,
  source: "docs/project.md",
  repository: "acme/widgets",
  version_source: "package.json",
};

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function project() {
  const repoRoot = mkdtempSync(join(tmpdir(), "rill-compiler-"));
  roots.push(repoRoot);
  mkdirSync(join(repoRoot, "docs"));
  writeFileSync(join(repoRoot, input.source), "# Widgets\n\nVersion {{rill:version}}.\n");
  writeFileSync(join(repoRoot, input.version_source), '{"version":"1.4.2"}');
  return { repoRoot };
}

test("the exported schema accepts v3 and rejects legacy fields and unsafe metadata", () => {
  const schema = loadSchema(packageRoot);
  expect(validateInput(schema, input)).toEqual({ valid: true, input });
  for (const invalid of [
    { schema_version: 2, identity: {} },
    { ...input, sections: {} },
    { ...input, repository: "https://github.com/acme/widgets" },
    { ...input, repository: "acme/widgets\n" },
    { ...input, repository: "acme/.." },
    { ...input, badges: { workflow: "nested/build.yml" } },
    { ...input, badges: { workflow: "build.yml\n" } },
    { ...input, badges: { license: { spdx: "MIT\n", path: "LICENSE" } } },
    { ...input, badges: { license: { spdx: "<MIT>", path: "LICENSE" } } },
  ]) {
    expect(validateInput(schema, invalid)).toMatchObject({
      valid: false,
      diagnostics: expect.arrayContaining([expect.objectContaining({ code: "input-invalid" })]),
    });
  }
});

test.each([
  "",
  "../outside.md",
  "/absolute.md",
  "docs/../safe.md",
  "docs//file.md",
  "C:\\file.md",
  "C:/file.md",
  "docs/report.md\n",
])("direct compilation rejects invalid source path %j", (source) => {
  expect(compile({ ...input, source }, project())).toMatchObject({
    ok: false,
    diagnostics: expect.arrayContaining([
      { code: "input-invalid", path: "/source", severity: "error", message: expect.any(String) },
    ]),
  });
});

test("readInput diagnoses missing or invalid JSON before compilation", () => {
  const path = join(project().repoRoot, "input.json");
  expect(readInput(path, packageRoot)).toMatchObject({
    valid: false,
    diagnostics: [{ code: "input-unreadable" }],
  });
  writeFileSync(path, "{");
  expect(readInput(path, packageRoot)).toMatchObject({
    valid: false,
    diagnostics: [{ code: "input-unreadable" }],
  });
});

test.each([
  "{}",
  "{",
  '{"version":"1.0.0-01"}',
  '{"version":"01.0.0"}',
  '{"version":"1.0.0\\n"}',
  JSON.stringify({ version: '1.0.0"><img>' }),
])("compilation rejects invalid version metadata %s", (manifest) => {
  const options = project();
  writeFileSync(join(options.repoRoot, input.version_source), manifest);
  expect(compile(input, options)).toMatchObject({
    ok: false,
    diagnostics: [{ code: "version-source-invalid" }],
  });
});

test.each(["{{rill:unknown}}", "{{rill:version", "{{rill:\nversion}}"])(
  "compilation rejects an unknown or incomplete substitution %j",
  (source) => {
    const options = project();
    writeFileSync(join(options.repoRoot, input.source), source);
    expect(compile(input, options)).toMatchObject({
      ok: false,
      diagnostics: [
        {
          code: "readme-input-invalid",
          message: expect.stringContaining("unknown README substitution"),
        },
      ],
    });
  },
);

test("compilation rejects invalid UTF-8 and a directory in place of the Markdown source", () => {
  const options = project();
  const path = join(options.repoRoot, input.source);
  writeFileSync(path, Uint8Array.of(0xff));
  expect(compile(input, options)).toMatchObject({
    ok: false,
    diagnostics: [{ code: "readme-input-invalid" }],
  });
  rmSync(path);
  mkdirSync(path);
  expect(compile(input, options)).toMatchObject({
    ok: false,
    diagnostics: [{ message: "must be a regular file" }],
  });
});

test("all configured file references reject symlinks outside the project", () => {
  const options = project();
  const outside = join(project().repoRoot, input.source);
  const badges = { license: { spdx: "MIT", path: "LICENSE" }, workflow: "build.yml" };
  mkdirSync(join(options.repoRoot, ".github/workflows"), { recursive: true });
  writeFileSync(join(options.repoRoot, input.source), "# Widgets\n\n{{rill:badges}}\n");
  writeFileSync(join(options.repoRoot, badges.license.path), "MIT\n");
  writeFileSync(join(options.repoRoot, ".github/workflows/build.yml"), "name: Build\n");
  for (const reference of [
    input.source,
    input.version_source,
    badges.license.path,
    ".github/workflows/build.yml",
  ]) {
    const path = join(options.repoRoot, reference);
    const data = readFileSync(path);
    rmSync(path);
    symlinkSync(outside, path);
    expect(compile({ ...input, badges }, options)).toMatchObject({
      ok: false,
      diagnostics: [{ message: "must resolve to a file inside the project root" }],
    });
    rmSync(path);
    writeFileSync(path, data);
  }
});

test("the Markdown source cannot resolve to the generated output", () => {
  const options = project();
  const output = join(options.repoRoot, "README.md");
  writeFileSync(output, "previous README");
  const alias = join(options.repoRoot, input.source);
  rmSync(alias);
  symlinkSync(output, alias);
  expect(compile(input, options)).toMatchObject({
    ok: false,
    diagnostics: [{ message: "must not reference the generated README.md" }],
  });
  expect(readFileSync(output, "utf8")).toBe("previous README");
});

test("check reports missing and stale output without writing, and build preserves permissions", () => {
  const options = project();
  const path = join(options.repoRoot, "README.md");
  expect(check(input, options)).toMatchObject({
    ok: false,
    diagnostics: [{ code: "output-missing" }],
  });
  expect(existsSync(path)).toBe(false);
  const result = compile(input, options);
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  const stale = result.outputs[0].content.replace("1.4.2", "1.4.1");
  writeFileSync(path, stale);
  chmodSync(path, 0o664);
  expect(check(input, options)).toMatchObject({
    ok: false,
    diagnostics: [{ code: "output-stale", message: expect.stringContaining("line 5") }],
  });
  expect(readFileSync(path, "utf8")).toBe(stale);
  expect(writeOutputs(result.outputs, input, options)).toEqual([]);
  expect(lstatSync(path).mode & 0o777).toBe(0o664);
  expect(check(input, options).ok).toBe(true);
});

test("write refuses undeclared or multiple outputs without touching the destination", () => {
  const options = project();
  const path = join(options.repoRoot, "README.md");
  writeFileSync(path, "previous README");
  const valid: OutputFile = { path: "README.md", template: "readme", content: "replacement" };
  // 故意构造外部调用者传入的非法路径，验证运行时边界。
  const invalid = { ...valid, path: "docs/escape.md" } as unknown as OutputFile;
  for (const outputs of [[invalid], [valid, invalid]]) {
    expect(writeOutputs(outputs, input, options)).toMatchObject([{ code: "write-undeclared" }]);
  }
  expect(readFileSync(path, "utf8")).toBe("previous README");
  expect(existsSync(join(options.repoRoot, "docs/escape.md"))).toBe(false);
});

test("build and check refuse a symlink or directory in place of the output", () => {
  const options = project();
  const result = compile(input, options);
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  const target = join(project().repoRoot, "untouched.md");
  writeFileSync(target, "unchanged");
  const path = join(options.repoRoot, "README.md");
  for (const create of [() => symlinkSync(target, path), () => mkdirSync(path)]) {
    create();
    expect(writeOutputs(result.outputs, input, options)).toMatchObject([{ code: "output-unsafe" }]);
    expect(check(input, options)).toMatchObject({
      ok: false,
      diagnostics: [{ code: "output-unsafe" }],
    });
    rmSync(path, { recursive: true });
  }
  expect(readFileSync(target, "utf8")).toBe("unchanged");
});
