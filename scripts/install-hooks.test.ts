import { expect, test } from "bun:test";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = resolve(import.meta.dir, "..");
const INSTALLER = resolve(ROOT, "scripts/install-hooks.ts");

function temporaryRepo() {
  const repo = mkdtempSync(join(tmpdir(), "rill-hooks-install-"));
  const init = spawnSync("git", ["init", "--quiet"], { cwd: repo, encoding: "utf8" });
  expect(init.status).toBe(0);
  writeFileSync(join(repo, "package.json"), readFileSync(join(ROOT, "package.json")));
  writeFileSync(join(repo, "lefthook.yml"), readFileSync(join(ROOT, "lefthook.yml")));
  writeFileSync(join(repo, "commitlint.config.mjs"), readFileSync(join(ROOT, "commitlint.config.mjs")));
  mkdirSync(join(repo, "scripts"), { recursive: true });
  writeFileSync(join(repo, "scripts", "install-hooks.ts"), readFileSync(INSTALLER));
  symlinkSync(join(ROOT, "node_modules"), join(repo, "node_modules"), "dir");
  return repo;
}

test("hook installer refuses to replace an existing commit-msg hook", () => {
  const repo = temporaryRepo();
  try {
    const hooks = join(repo, ".git", "hooks");
    mkdirSync(hooks, { recursive: true });
    const original = "#!/bin/sh\nprintf 'existing hook ran\\n' >> hook-marker\n";
    writeFileSync(join(hooks, "commit-msg"), original, { mode: 0o755 });

    const result = spawnSync(process.execPath, ["run", "hooks:install"], {
      cwd: repo,
      env: { ...process.env, PATH: `${join(ROOT, "node_modules/.bin")}:${process.env.PATH ?? ""}` },
      encoding: "utf8",
    });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("Refusing to replace an existing commit-msg hook");
    expect(readFileSync(join(hooks, "commit-msg"), "utf8")).toBe(original);
    expect(existsSync(join(hooks, "commit-msg.old"))).toBe(false);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test("hook installer succeeds in a Git repository without an existing hook", () => {
  const repo = temporaryRepo();
  try {
    const result = spawnSync(process.execPath, ["run", "hooks:install"], {
      cwd: repo,
      env: { ...process.env, PATH: `${join(ROOT, "node_modules/.bin")}:${process.env.PATH ?? ""}` },
      encoding: "utf8",
    });
    expect(result.error).toBeUndefined();
    expect(result.status).toBe(0);
    expect(readFileSync(join(repo, ".git", "hooks", "commit-msg"), "utf8")).toContain("LEFTHOOK");
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});
