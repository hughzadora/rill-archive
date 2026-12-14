import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dir, "..");
const FIXTURES = resolve(ROOT, "toolchain/fixtures/commit-msg");

function git(cwd: string, args: string[], env: NodeJS.ProcessEnv = {}) {
  return spawnSync("git", args, {
    cwd,
    env: { ...process.env, ...env },
    encoding: "utf8",
  });
}

function assertOk(result: ReturnType<typeof spawnSync>) {
  expect(result.error).toBeUndefined();
  expect(result.status).toBe(0);
}

function withGitRepo(run: (repo: string) => void) {
  const repo = mkdtempSync(join(tmpdir(), "rill-commitlint-"));
  try {
    assertOk(git(repo, ["init", "--quiet"]));
    assertOk(git(repo, ["config", "user.name", "Rill test"]));
    assertOk(git(repo, ["config", "user.email", "rill-test@example.invalid"]));
    mkdirSync(join(repo, ".git", "hooks"), { recursive: true });
    writeFileSync(join(repo, "oxfmt.json"), readFileSync(join(ROOT, "oxfmt.json")));
    writeFileSync(join(repo, "lefthook.yml"), readFileSync(join(ROOT, "lefthook.yml")));
    writeFileSync(
      join(repo, "commitlint.config.mjs"),
      readFileSync(join(ROOT, "commitlint.config.mjs")),
    );
    writeFileSync(join(repo, "package.json"), readFileSync(join(ROOT, "package.json")));
    mkdirSync(join(repo, "scripts"), { recursive: true });
    writeFileSync(
      join(repo, "scripts", "install-hooks.ts"),
      readFileSync(join(ROOT, "scripts/install-hooks.ts")),
    );
    symlinkSync(join(ROOT, "node_modules"), join(repo, "node_modules"), "dir");
    // Keep all generated Git hooks inside this disposable repository.
    assertOk(git(repo, ["config", "core.hooksPath", join(repo, ".git", "hooks")]));
    run(repo);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
}

test("the Git commit-msg hook accepts and rejects Conventional Commit headers", () => {
  withGitRepo((repo) => {
    const env = { PATH: `${join(ROOT, "node_modules/.bin")}:${process.env.PATH ?? ""}` };
    assertOk(
      spawnSync(process.execPath, ["run", "hooks:install"], { cwd: repo, env, encoding: "utf8" }),
    );
    writeFileSync(join(repo, "file.txt"), "content\n");
    assertOk(git(repo, ["add", "file.txt"]));

    const installedHook = readFileSync(join(repo, ".git", "hooks", "commit-msg"), "utf8");
    writeFileSync(join(repo, ".git", "hooks", "commit-msg"), "#!/bin/sh\nexit 0\n", {
      mode: 0o755,
    });
    writeFileSync(join(repo, "file.txt"), "change\n");
    assertOk(git(repo, ["add", "file.txt"]));
    const bypassed = git(repo, ["commit", "-m", "not conventional"], env);
    expect(bypassed.status).toBe(0);
    writeFileSync(join(repo, ".git", "hooks", "commit-msg"), installedHook, { mode: 0o755 });

    const valid = git(
      repo,
      ["commit", "--allow-empty", "--file", resolve(FIXTURES, "valid.txt")],
      env,
    );
    expect(valid.error).toBeUndefined();
    expect(valid.status).toBe(0);

    writeFileSync(join(repo, "file.txt"), "changed\n");
    assertOk(git(repo, ["add", "file.txt"]));
    const invalid = git(repo, ["commit", "--file", resolve(FIXTURES, "invalid.txt")], env);
    expect(invalid.error).toBeUndefined();
    expect(invalid.status).not.toBe(0);
    expect(invalid.stdout + invalid.stderr).toContain("type-empty");
  });
});

test("the fixture headers have the expected commitlint result", () => {
  const valid = spawnSync(
    process.execPath,
    ["--bun", "run", "commitlint", "--edit", resolve(FIXTURES, "valid.txt")],
    {
      cwd: ROOT,
      encoding: "utf8",
    },
  );
  expect(valid.error).toBeUndefined();
  expect(valid.status).toBe(0);

  const invalid = spawnSync(
    process.execPath,
    ["--bun", "run", "commitlint", "--edit", resolve(FIXTURES, "invalid.txt")],
    {
      cwd: ROOT,
      encoding: "utf8",
    },
  );
  expect(invalid.error).toBeUndefined();
  expect(invalid.status).not.toBe(0);
});
