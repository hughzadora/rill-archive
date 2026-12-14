import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { readProject } from "../src/manifest";

const mode = process.argv[2];
if (mode !== "check" && mode !== "sync") throw new Error("Expected check or sync");
const {
  standard: { APP_SCHEMA },
  release,
} = readProject(process.cwd());
const { features, appCode, description, displayName } = APP_SCHEMA;
const changes = new Map<string, string>();

function derive(file: string, update: (current: Record<string, unknown>) => object) {
  const current = JSON.parse(readFileSync(file, "utf8"));
  const next = update(current);
  if (!isDeepStrictEqual(current, next)) changes.set(file, JSON.stringify(next, null, 2) + "\n");
}

function syncVersions() {
  // The root plugin manifest is the one source for the shared version; every
  // other release unit mirrors it.
  if (!features.claudePlugin) return;
  const { version } = release("plugin");
  for (const [enabled, workspace] of [
    [features.compiler, "packages/rill-compiler"],
    [features.standard, "packages/standard"],
  ] as const) {
    if (!enabled) continue;
    const file = `${workspace}/package.json`;
    derive(file, (current) => ({ ...current, version }));
  }
}

function syncPlugin() {
  if (!features.claudePlugin) return;
  const { marketplace, category } = features.claudePlugin;
  const { name, version } = release("plugin");
  derive("plugin.json", (current) => ({ ...current, name, description }));
  derive("plugins/rill/.claude-plugin/plugin.json", (current) => ({
    ...current,
    name,
    version,
    description,
  }));
  derive(".claude-plugin/marketplace.json", (current) => {
    if (
      !Array.isArray(current.plugins) ||
      current.plugins.length !== 1 ||
      current.plugins[0].source !== "./plugins/rill"
    )
      throw new Error("Expected the single local plugin");
    return {
      ...current,
      name: marketplace,
      description: `The complete ${displayName} skill bundle.`,
      plugins: [{ ...current.plugins[0], name, description, category }],
    };
  });
}

function syncCli() {
  if (!features.cli) return;
  if (!features.compiler) throw new Error("Rill CLI requires Compiler");
  const binaries = features.cli.binaries.map((name) => {
    const path = `./bin/${name}.ts`;
    if (!statSync(`packages/rill-compiler/${path}`).isFile())
      throw new Error(`Missing CLI: ${name}`);
    return [name, path];
  });
  derive("packages/rill-compiler/package.json", (current) => ({
    ...current,
    bin: Object.fromEntries(binaries),
  }));
}

if (features.compiler) release("compiler");
if (features.standard) release("standard");
syncVersions();
syncPlugin();
syncCli();
if (mode === "check") {
  if (changes.size) throw new Error(`${appCode} metadata drift: ${[...changes.keys()].join(", ")}`);
} else
  for (const [file, content] of changes) {
    const root = resolve(import.meta.dir, "..");
    const formatted = execFileSync(
      process.execPath,
      [resolve(root, "node_modules/.bin/oxfmt"), "-c", "oxfmt.json", "--stdin-filepath", file],
      { cwd: root, input: content },
    );
    writeFileSync(file, formatted);
  }
