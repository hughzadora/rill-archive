import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function pluginVersionMismatch(root: string): string | undefined {
  const rootManifestPath = resolve(root, "plugin.json");
  const hostManifestPath = resolve(root, "plugins/rill/.claude-plugin/plugin.json");
  const rootManifest = JSON.parse(readFileSync(rootManifestPath, "utf8"));
  const hostManifest = JSON.parse(readFileSync(hostManifestPath, "utf8"));
  const rootVersion = rootManifest.version;
  const hostVersion = hostManifest.version;

  if (typeof rootVersion !== "string" || rootVersion.length === 0) {
    return `Missing valid plugin version in ${rootManifestPath}`;
  }
  if (typeof hostVersion !== "string" || hostVersion.length === 0) {
    return `Missing valid plugin version in ${hostManifestPath}`;
  }
  if (rootVersion === hostVersion) return;
  return `Plugin version mismatch: ${rootManifestPath} (${rootVersion}) and ${hostManifestPath} (${hostVersion})`;
}

if (import.meta.main) {
  const mismatch = pluginVersionMismatch(process.cwd());
  if (mismatch) {
    console.error(mismatch);
    process.exit(1);
  }
}
