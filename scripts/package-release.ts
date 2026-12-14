import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { checksums, verifyAsset } from "./release-integrity";
import {
  appCode,
  bunVersion,
  lockfile,
  manifests,
  marketplaceRoot,
  pluginRoot,
  releaseLedger,
  workspaces,
} from "../src/layout";

const compiler = workspaces.compiler;
const standard = workspaces.standard;
const plugin = pluginRoot;
const [source, output, mode] = process.argv.slice(2);
if (!/^[0-9a-f]{40}$/.test(source ?? "") || !output) {
  throw new Error("Usage: just release-package <full-source-commit> <new-directory>");
}

function git(...args: string[]) {
  return execFileSync("git", args, { encoding: "utf8" }).trim();
}

const commit = git("rev-parse", "--verify", `${source}^{commit}`);
if (commit !== source) throw new Error(`Expected the source commit itself, got ${commit}`);
const expectedBun = git("show", `${commit}:${bunVersion}`);
if (Bun.version !== expectedBun) throw new Error(`Expected Bun ${expectedBun}, got ${Bun.version}`);
const tree = git("rev-parse", `${commit}^{tree}`);
const pins = checksums(git("show", `${commit}:${releaseLedger}`));
const calculated = execFileSync("bash", ["scripts/version.sh", commit], {
  encoding: "utf8",
}).trim();
const preview = mode === "--preview";
if (preview && !calculated.includes("-dev.")) throw new Error("Expected a development build");
const version = preview ? calculated.split("-")[0] : calculated;
const destination = resolve(output);
const stage = mkdtempSync(join(tmpdir(), "rill-release-"));
const archives = join(stage, "archives");
const root = join(stage, "source");

function bun(cwd: string, ...args: string[]) {
  execFileSync(process.execPath, args, { cwd, stdio: "inherit" });
}

function manifest(path: string) {
  const data = JSON.parse(readFileSync(join(root, path), "utf8"));
  if (typeof data.version !== "string" || data.version !== version) {
    throw new Error(`Invalid release version in ${path}`);
  }
  return data;
}

function asset(name: string, version: string) {
  const sha256 = createHash("sha256")
    .update(readFileSync(join(archives, name)))
    .digest("hex");
  if ((!preview && !version.includes("-dev.")) || pins.has(name)) verifyAsset(pins, name, sha256);
  return { name, version, sha256, commit };
}

function pack(unit: "compiler" | "standard") {
  const { version } = manifest(manifests[unit]);
  const before = new Set(readdirSync(archives));
  bun(
    join(root, workspaces[unit]),
    "pm",
    "pack",
    "--ignore-scripts",
    "--destination",
    archives,
    "--quiet",
  );
  // The packer names the archive, so the release names the archive it wrote.
  const created = readdirSync(archives).filter((file) => !before.has(file));
  if (created.length !== 1) throw new Error(`Expected one archive from ${unit}`);
  return asset(created[0], version);
}

// Bun preserves file permissions in tar headers, including generated declarations.
const priorMask = process.umask(0o002);
// The source commit's own time stamps both archives, so a rebuild of the same
// commit reproduces the same bytes instead of depending on when it ran.
const mtime = git("show", "-s", "--format=%cI", commit);
try {
  mkdirSync(root);
  mkdirSync(archives);
  const archive = ["-c", "tar.umask=0002", "archive", `--mtime=${mtime}`];
  execFileSync("tar", ["-xpf", "-", "-C", root], {
    input: execFileSync("git", [...archive, tree], { maxBuffer: 64 * 1024 * 1024 }),
  });
  for (const path of [manifests.plugin, manifests.host, manifests.compiler, manifests.standard]) {
    const file = join(root, path);
    const data = JSON.parse(readFileSync(file, "utf8"));
    data.version = version;
    writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
  }
  const lock = join(root, lockfile);
  const data = Bun.JSON5.parse(readFileSync(lock, "utf8")) as {
    workspaces: Record<string, { version: string }>;
  };
  for (const path of [compiler, standard]) data.workspaces[path].version = version;
  writeFileSync(lock, JSON.stringify(data, null, 2) + "\n");
  bun(root, "install", "--frozen-lockfile", "--ignore-scripts");
  bun(root, "scripts/check-release-versions.ts");
  bun(join(root, standard), "run", "build");
  manifest(manifests.plugin);
  const { repository } = manifest(manifests.compiler);
  const pluginArchive = `${appCode}-${version}.tgz`;
  execFileSync("tar", [
    "--sort=name",
    "--mtime=" + mtime,
    "--owner=0",
    "--group=0",
    "--numeric-owner",
    "-czf",
    join(archives, pluginArchive),
    "-C",
    root,
    manifests.plugin,
    marketplaceRoot,
    plugin,
  ]);
  const assets = [asset(pluginArchive, version), pack("compiler"), pack("standard")];
  mkdirSync(destination);
  if (!preview)
    for (const { name } of assets) copyFileSync(join(archives, name), join(destination, name));
  writeFileSync(
    join(destination, "SHA256SUMS"),
    assets.map(({ name, sha256 }) => `${sha256}  ${name}\n`).join(""),
  );
  writeFileSync(
    join(destination, "provenance.json"),
    JSON.stringify(
      { repository, commit, tree, calculated, preview, bun: Bun.version, assets },
      null,
      2,
    ) + "\n",
  );
  console.log(`Packaged ${commit} in ${destination}`);
} finally {
  process.umask(priorMask);
  rmSync(stage, { recursive: true, force: true });
}
