import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { manifests, root } from "../src/layout";

const file = manifests.plugin;
const manifest = JSON.parse(readFileSync(file, "utf8")) as { name?: string; version?: string };
const current = manifest.version;
if (
  typeof current !== "string" ||
  !/^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/.test(current)
) {
  throw new Error(`The plugin manifest must declare a release version: ${current}`);
}
// The package manager owns the version rules. The plugin manifest is not a
// package, so the increment runs on a scratch copy and no tag is created.
const stage = mkdtempSync(join(tmpdir(), "rill-version-"));
try {
  writeFileSync(
    join(stage, "package.json"),
    JSON.stringify({ name: manifest.name ?? "rill", version: current }),
  );
  execFileSync(process.execPath, ["pm", "version", "patch", "--no-git-tag-version"], {
    cwd: stage,
    stdio: "ignore",
  });
  const next = JSON.parse(readFileSync(join(stage, "package.json"), "utf8")).version as string;
  const formatted = execFileSync(
    process.execPath,
    [resolve(root, "node_modules/.bin/oxfmt"), "-c", "oxfmt.json", "--stdin-filepath", file],
    { cwd: root, input: JSON.stringify({ ...manifest, version: next }, null, 2) + "\n" },
  );
  writeFileSync(file, formatted);
  console.log(`Version advanced from ${current} to ${next}`);
} finally {
  rmSync(stage, { recursive: true, force: true });
}
