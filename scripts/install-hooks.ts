import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const root = resolve(import.meta.dir, "..");
const hooksPath = spawnSync("git", ["rev-parse", "--git-path", "hooks"], {
  cwd: root,
  encoding: "utf8",
});

if (hooksPath.error || hooksPath.status !== 0) {
  console.error("hooks:install must run inside a Git worktree");
  process.exit(1);
}

const hooksDir = resolve(root, hooksPath.stdout.trim());
const hooks = spawnSync(process.execPath, ["--bun", "run", "lefthook", "dump"], {
  cwd: root,
  encoding: "utf8",
});
if (hooks.error || hooks.status !== 0) {
  process.stderr.write(hooks.stderr);
  process.exit(hooks.status ?? 1);
}

const hookNames = [...hooks.stdout.matchAll(/^([\w-]+):$/gm)].map((match) => match[1]);
for (const hook of hookNames) {
  const path = resolve(hooksDir, hook);
  if (existsSync(path) && !readFileSync(path, "utf8").includes("LEFTHOOK")) {
    console.error(`Refusing to replace an existing ${hook} hook: ${path}`);
    process.exit(1);
  }
}

const install = spawnSync(process.execPath, ["--bun", "run", "lefthook", "install"], {
  cwd: root,
  stdio: "inherit",
});
process.exit(install.status ?? 1);
