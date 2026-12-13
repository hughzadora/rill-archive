import { expect, test } from "bun:test";
import { execFileSync, spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dir, "..");

function git(cwd: string, ...args: string[]) {
  return spawnSync("git", args, { cwd, encoding: "utf8" });
}

test("Git commit-msg hook rejects invalid and accepts Conventional Commit messages", () => {
  const repo = mkdtempSync(join(tmpdir(), "rill-commitlint-"));
  try {
    for (const [source, target] of [
      ["package.json", "package.json"],
      ["lefthook.yml", "lefthook.yml"],
      ["commitlint.config.mjs", "commitlint.config.mjs"],
    ])
      copyFileSync(join(ROOT, source), join(repo, target));
    symlinkSync(join(ROOT, "node_modules"), join(repo, "node_modules"), "dir");
    writeFileSync(join(repo, "README.md"), "# Fixture\n");

    expect(git(repo, "init", "-q").status).toBe(0);
    expect(git(repo, "config", "user.name", "Test").status).toBe(0);
    expect(git(repo, "config", "user.email", "test@example.invalid").status).toBe(0);
    expect(git(repo, "add", "README.md").status).toBe(0);
    expect(git(repo, "commit", "-m", "chore: initialize fixture").status).toBe(0);

    const install = spawnSync(join(ROOT, "node_modules/.bin/lefthook"), ["install", "-f"], {
      cwd: repo,
      encoding: "utf8",
    });
    expect(install.status).toBe(0);

    writeFileSync(join(repo, "README.md"), "# Changed\n");
    expect(git(repo, "add", "README.md").status).toBe(0);
    const before = execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: repo,
      encoding: "utf8",
    }).trim();
    const invalidMessage = readFileSync(
      join(ROOT, "toolchain/fixtures/commit-msg/invalid.txt"),
      "utf8",
    );
    const invalid = spawnSync("git", ["commit", "-F", "-"], {
      cwd: repo,
      input: invalidMessage,
      encoding: "utf8",
    });
    expect(invalid.error).toBeUndefined();
    expect(invalid.status).not.toBe(0);
    expect(invalid.stdout + invalid.stderr).toContain("type-empty");
    expect(execFileSync("git", ["rev-parse", "HEAD"], { cwd: repo, encoding: "utf8" }).trim()).toBe(
      before,
    );

    const validMessage = readFileSync(
      join(ROOT, "toolchain/fixtures/commit-msg/valid.txt"),
      "utf8",
    );
    const commit = spawnSync("git", ["commit", "-F", "-"], {
      cwd: repo,
      input: validMessage,
      encoding: "utf8",
    });
    expect(commit.status).toBe(0);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});
