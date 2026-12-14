import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import semver from "semver";

const file = "plugin.json";
const manifest = JSON.parse(readFileSync(file, "utf8")) as { version?: string };
const current = manifest.version;
if (typeof current !== "string" || !semver.valid(current)) {
  throw new Error(`The plugin manifest declares no release version: ${current}`);
}
if (semver.prerelease(current)) {
  throw new Error(`The plugin manifest must declare a release version, not a build: ${current}`);
}
const next = semver.inc(current, "patch");
if (!next) throw new Error(`Cannot advance ${current}`);
const root = resolve(import.meta.dir, "..");
const formatted = execFileSync(
  process.execPath,
  [resolve(root, "node_modules/.bin/oxfmt"), "-c", "oxfmt.json", "--stdin-filepath", file],
  { cwd: root, input: JSON.stringify({ ...manifest, version: next }, null, 2) + "\n" },
);
writeFileSync(file, formatted);
console.log(`Version advanced from ${current} to ${next}`);
