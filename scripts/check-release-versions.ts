import { JSON5 } from "bun";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { manifests, workspaces } from "../src/layout";

const host = manifests.host;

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
    manifests.plugin,
    JSON.parse(read(manifests.plugin)).version,
    resolve(root, host),
    JSON.parse(read(host)).version,
  );
  const lockfile = JSON5.parse(read("bun.lock")) as {
    workspaces?: Record<string, { version?: unknown }>;
  };
  for (const unit of ["compiler", "standard"] as const) {
    const manifest = manifests[unit];
    const workspace = workspaces[unit];
    compareVersions(
      manifest,
      JSON.parse(read(manifest)).version,
      "bun.lock",
      lockfile.workspaces?.[workspace]?.version,
    );
    compareVersions(
      manifests.plugin,
      JSON.parse(read(manifests.plugin)).version,
      manifest,
      JSON.parse(read(manifest)).version,
    );
  }
}

try {
  checkReleaseVersions(process.cwd());
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
