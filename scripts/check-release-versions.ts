import { JSON5 } from "bun";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const compiler = "packages/rill-compiler";
const host = "plugins/rill/.claude-plugin/plugin.json";

function compareVersions(source: string, version: unknown, mirror: string, mirrored: unknown) {
  for (const [path, value] of [
    [source, version],
    [mirror, mirrored],
  ]) {
    if (typeof value !== "string" || value.length === 0) {
      throw new Error(`Missing valid version in ${path}`);
    }
  }
  if (version !== mirrored) {
    throw new Error(`Version mismatch: ${source} (${version}) and ${mirror} (${mirrored})`);
  }
}

function checkReleaseVersions(root: string) {
  const read = (path: string) => readFileSync(resolve(root, path), "utf8");
  compareVersions(
    "plugin.json",
    JSON.parse(read("plugin.json")).version,
    resolve(root, host),
    JSON.parse(read(host)).version,
  );
  const compilerManifest = `${compiler}/package.json`;
  const lockfile = JSON5.parse(read("bun.lock")) as {
    workspaces?: Record<string, { version?: unknown }>;
  };
  compareVersions(
    compilerManifest,
    JSON.parse(read(compilerManifest)).version,
    "bun.lock",
    lockfile.workspaces?.[compiler]?.version,
  );
}

try {
  checkReleaseVersions(process.cwd());
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
