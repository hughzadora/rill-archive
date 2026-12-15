import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// The repository layout has one source. The scripts, the manifest reader and
// the toolchain reach for these paths from here, so a move touches this file
// alone. It reads no package, so it stays usable before the workspace is
// built.
const root = resolve(import.meta.dir, "..");
const app = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8")) as {
  appMeta?: { appCode?: string };
};
const appCode = app.appMeta?.appCode;
if (!appCode) throw new Error("The app manifest must declare an app code");

export { appCode, root };

export const workspaces = {
  compiler: "packages/rill-compiler",
  standard: "packages/standard",
  api: "apps/api",
} as const;

export const pluginRoot = `plugins/${appCode}`;
export const marketplaceRoot = ".claude-plugin";

export const manifests = {
  plugin: "plugin.json",
  host: `${pluginRoot}/.claude-plugin/plugin.json`,
  marketplace: `${marketplaceRoot}/marketplace.json`,
  compiler: `${workspaces.compiler}/package.json`,
  standard: `${workspaces.standard}/package.json`,
  api: `${workspaces.api}/package.json`,
  project: "package.json",
} as const;

export const lockfile = "bun.lock";
export const bunVersion = ".bun-version";
export const releaseLedger = "release/SHA256SUMS";
export const projectInput = "rill-compiler.json";
export const qualityPins = `${workspaces.compiler}/quality/versions.json`;

// Binaries the `just` recipes invoke. They live here so a workspace move
// changes this file, not a recipe string.
export const bins = {
  compiler: `${workspaces.compiler}/bin/rill-compiler.ts`,
  quality: `${workspaces.compiler}/bin/rill-quality.ts`,
} as const;

// `just` cannot import TypeScript, so a recipe reads a path by name:
// `bun src/layout.ts compiler_bin`. The names are the recipe vocabulary, and
// an unknown name fails rather than printing an empty path.
const named: Record<string, string> = {
  compiler_bin: bins.compiler,
  quality_bin: bins.quality,
  plugin_dir: pluginRoot,
  standard_dir: workspaces.standard,
  project_input: projectInput,
};
if (import.meta.main) {
  const name = process.argv[2];
  const path = name === undefined ? undefined : named[name];
  if (path === undefined) {
    console.error(`unknown layout name: ${name ?? "(missing)"}`);
    process.exit(2);
  }
  console.log(path);
}
