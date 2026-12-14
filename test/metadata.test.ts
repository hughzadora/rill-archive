import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { symlinkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { APP_SCHEMA, getUserAgent, getVersion, getApiPath } from "../src/index";

const host = "plugins/rill/.claude-plugin/plugin.json";
const market = ".claude-plugin/marketplace.json";
const compiler = "packages/rill-compiler/package.json";
const standard = "packages/standard/package.json";
const files = ["package.json", "plugin.json", host, market, compiler, standard];
const project = "rill-compiler.json";

test("Rill exposes only immutable metadata and resolves versions by unit", () => {
  expect(Object.isFrozen(APP_SCHEMA.features)).toBe(true);
  expect(Object.keys(APP_SCHEMA).sort()).toEqual([
    "appCode",
    "description",
    "displayName",
    "features",
  ]);
  expect(getApiPath?.("health")).toBe("/api/health");
  for (const [unit, file] of [
    ["compiler", compiler],
    ["standard", standard],
    ["plugin", "plugin.json"],
  ] as const) {
    const { name, version } = JSON.parse(readFileSync(file, "utf8"));
    expect(getVersion(unit)).toBe(version);
    expect(getUserAgent(unit)).toBe(`${name.replace(/^@/, "").replace("/", "-")}/${version}`);
  }
});

test("metadata check never writes; sync converges without changing version authorities", () => {
  const root = mkdtempSync(join(tmpdir(), "metadata-"));
  const at = (file: string) => join(root, file);
  const read = (file: string) => readFileSync(at(file), "utf8");
  const snapshot = () => files.map(read);
  const run = (mode: string) =>
    spawnSync(process.execPath, [resolve("scripts/metadata.ts"), mode], {
      cwd: root,
      encoding: "utf8",
    });
  try {
    for (const file of [
      ...files,
      project,
      "packages/rill-compiler/bin/rill-compiler.ts",
      "packages/rill-compiler/bin/rill-quality.ts",
    ]) {
      mkdirSync(dirname(at(file)), { recursive: true });
      writeFileSync(at(file), readFileSync(file));
    }
    const manifest = JSON.parse(read("package.json"));
    manifest.description = "Updated";
    writeFileSync(at("package.json"), JSON.stringify(manifest));
    writeFileSync(at(compiler), JSON.stringify({ ...JSON.parse(read(compiler)), bin: {} }));
    const before = snapshot();
    expect(run("check").stderr).toContain("metadata drift");
    expect(snapshot()).toEqual(before);
    expect(run("sync").status).toBe(0);
    const after = snapshot();
    expect(run("check").status).toBe(0);
    expect(run("sync").status).toBe(0);
    expect(snapshot()).toEqual(after);
    for (const file of ["plugin.json", host])
      expect(JSON.parse(read(file)).description).toBe("Updated");
    expect(JSON.parse(read(market)).plugins[0].description).toBe("Updated");
    expect(Object.keys(JSON.parse(read(compiler)).bin)).toEqual(
      manifest.appMeta.features.cli.binaries,
    );
    for (const file of ["plugin.json", compiler, standard])
      expect(JSON.parse(read(file)).version).toBe(JSON.parse(before[files.indexOf(file)]).version);
    // One manifest carries several derived fields, so a sync keeps both.
    const plugin = JSON.parse(read("plugin.json"));
    plugin.version = "9.9.9";
    writeFileSync(at("plugin.json"), JSON.stringify(plugin));
    writeFileSync(at(compiler), JSON.stringify({ ...JSON.parse(read(compiler)), bin: {} }));
    expect(run("check").stderr).toContain("metadata drift");
    expect(run("sync").status).toBe(0);
    expect(JSON.parse(read(compiler)).version).toBe("9.9.9");
    expect(Object.keys(JSON.parse(read(compiler)).bin)).toEqual(
      manifest.appMeta.features.cli.binaries,
    );
    // The project manifest is the one source for the project identity.
    const config = JSON.parse(read(project));
    config.repository = "example/other";
    writeFileSync(at(project), JSON.stringify(config));
    expect(run("check").stderr).toContain("metadata drift");
    expect(run("sync").status).toBe(0);
    for (const file of ["plugin.json", host, compiler])
      expect(JSON.parse(read(file)).repository).toBe("https://github.com/example/other");
    expect(JSON.parse(read("plugin.json")).author.name).toBe("example");
    expect(JSON.parse(read(host)).author.name).toBe("example");
    expect(JSON.parse(read(market)).owner.name).toBe("example");
    writeFileSync(at(project), readFileSync(project, "utf8"));
    expect(run("sync").status).toBe(0);
    expect(run("check").status).toBe(0);
    rmSync(at("packages/rill-compiler/bin/rill-quality.ts"));
    expect(run("check").status).not.toBe(0);
    manifest.appMeta.features.cli = false;
    manifest.appMeta.features.claudePlugin = false;
    rmSync(at(host));
    writeFileSync(at("package.json"), JSON.stringify(manifest));
    expect(run("check").status).toBe(0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("Rill pins cannot omit a required Standard tool", () => {
  const root = mkdtempSync(join(tmpdir(), "pins-"));
  try {
    for (const dir of ["node_modules", "packages"])
      symlinkSync(resolve(dir), join(root, dir), "dir");
    writeFileSync(join(root, ".bun-version"), readFileSync(".bun-version"));
    const git = spawnSync("git", ["init", "--quiet"], { cwd: root });
    expect(git.status).toBe(0);
    const manifest = JSON.parse(readFileSync("package.json", "utf8"));
    delete manifest.devDependencies.knip;
    writeFileSync(join(root, "package.json"), JSON.stringify(manifest));
    const result = spawnSync(process.execPath, [resolve("toolchain/check-pins.ts")], {
      cwd: root,
      encoding: "utf8",
    });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("Missing knip");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("bun-types must follow the .bun-version runtime pin", () => {
  const root = mkdtempSync(join(tmpdir(), "pins-bun-"));
  try {
    for (const dir of ["node_modules", "packages"])
      symlinkSync(resolve(dir), join(root, dir), "dir");
    writeFileSync(join(root, ".bun-version"), readFileSync(".bun-version"));
    const git = spawnSync("git", ["init", "--quiet"], { cwd: root });
    expect(git.status).toBe(0);
    const manifest = JSON.parse(readFileSync("package.json", "utf8"));
    manifest.devDependencies["bun-types"] = "0.0.1";
    writeFileSync(join(root, "package.json"), JSON.stringify(manifest));
    const result = spawnSync(process.execPath, [resolve("toolchain/check-pins.ts")], {
      cwd: root,
      encoding: "utf8",
    });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("bun-types must match .bun-version");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
