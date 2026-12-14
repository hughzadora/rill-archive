import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createHash } from "node:crypto";

const compiler = "packages/rill-compiler";
const plugin = "plugins/rill";
const [source, output] = process.argv.slice(2);
if (!/^[0-9a-f]{40}$/.test(source ?? "") || !output) {
  throw new Error("Usage: just release-package <full-source-commit> <new-directory>");
}

const commit = execFileSync("git", ["rev-parse", "--verify", `${source}^{commit}`], {
  encoding: "utf8",
}).trim();
if (commit !== source) throw new Error(`Expected the source commit itself, got ${commit}`);
const { packageManager } = JSON.parse(
  execFileSync("git", ["show", `${commit}:package.json`], { encoding: "utf8" }),
);
if (`bun@${Bun.version}` !== packageManager)
  throw new Error(`Expected ${packageManager}, got bun@${Bun.version}`);

const stage = mkdtempSync(join(tmpdir(), "rill-release-"));
const destination = resolve(output);
try {
  execFileSync("tar", ["-x", "-C", stage], {
    input: execFileSync("git", [
      "archive",
      commit,
      "plugin.json",
      ".claude-plugin",
      plugin,
      compiler,
    ]),
  });
  const compilerManifest = JSON.parse(readFileSync(join(stage, compiler, "package.json"), "utf8"));
  const pluginManifest = JSON.parse(readFileSync(join(stage, "plugin.json"), "utf8"));
  const hostManifest = JSON.parse(
    readFileSync(join(stage, plugin, ".claude-plugin/plugin.json"), "utf8"),
  );
  if (pluginManifest.version !== hostManifest.version)
    throw new Error("Plugin host version is stale");

  mkdirSync(destination);
  execFileSync(process.execPath, ["pm", "pack", "--destination", destination, "--quiet"], {
    cwd: join(stage, compiler),
    stdio: "inherit",
  });
  const pluginAsset = `rill-${pluginManifest.version}.tgz`;
  execFileSync("git", [
    "archive",
    "--format=tar.gz",
    "-o",
    join(destination, pluginAsset),
    commit,
    "plugin.json",
    ".claude-plugin",
    plugin,
  ]);
  const assets = [
    { name: pluginAsset, version: pluginManifest.version },
    { name: `rill-compiler-${compilerManifest.version}.tgz`, version: compilerManifest.version },
  ].map((asset) => ({
    ...asset,
    sha256: createHash("sha256")
      .update(readFileSync(join(destination, asset.name)))
      .digest("hex"),
  }));
  writeFileSync(
    join(destination, "SHA256SUMS"),
    assets.map(({ name, sha256 }) => `${sha256}  ${name}\n`).join(""),
  );
  writeFileSync(
    join(destination, "provenance.json"),
    JSON.stringify(
      { repository: compilerManifest.repository, commit, bun: Bun.version, assets },
      null,
      2,
    ) + "\n",
  );
  console.log(`Packaged ${commit} in ${destination}`);
} finally {
  rmSync(stage, { recursive: true, force: true });
}
