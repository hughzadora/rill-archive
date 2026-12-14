import { expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = resolve(import.meta.dir, "..");
const INSTALLER = resolve(ROOT, "scripts/install-hooks.ts");
const BUN = process.execPath;

function temporaryRepo(name: string) {
  const repo = mkdtempSync(join(tmpdir(), `rill-hooks-${name}-`));
  expect(spawnSync("git", ["init", "--quiet"], { cwd: repo }).status).toBe(0);
  for (const file of ["package.json", "bun.lock", "oxfmt.json"]) {
    writeFileSync(join(repo, file), readFileSync(join(ROOT, file)));
  }
  writeFileSync(join(repo, "lefthook.yml"), readFileSync(join(ROOT, "lefthook.yml")));
  writeFileSync(
    join(repo, "commitlint.config.mjs"),
    readFileSync(join(ROOT, "commitlint.config.mjs")),
  );
  mkdirSync(join(repo, "packages/standard"), { recursive: true });
  writeFileSync(
    join(repo, "packages/standard/package.json"),
    readFileSync(join(ROOT, "packages/standard/package.json")),
  );
  mkdirSync(join(repo, "scripts"), { recursive: true });
  writeFileSync(join(repo, "scripts/install-hooks.ts"), readFileSync(INSTALLER));
  const install = spawnSync(BUN, ["install", "--frozen-lockfile", "--ignore-scripts"], {
    cwd: repo,
    encoding: "utf8",
  });
  expect(install.status).toBe(0);
  return repo;
}

function install(repo: string) {
  return spawnSync(BUN, ["run", "hooks:install"], {
    cwd: repo,
    encoding: "utf8",
  });
}

function git(repo: string, args: string[], env: NodeJS.ProcessEnv = {}) {
  return spawnSync("git", args, {
    cwd: repo,
    env: { ...process.env, ...env },
    encoding: "utf8",
  });
}

test("hook installer refuses to replace an existing commit-msg hook", () => {
  const repo = temporaryRepo("custom");
  try {
    const hooks = join(repo, ".git/hooks");
    mkdirSync(hooks, { recursive: true });
    const original = "#!/bin/sh\nprintf 'existing hook ran\\n' >> hook-marker\n";
    writeFileSync(join(hooks, "commit-msg"), original, { mode: 0o755 });

    const result = install(repo);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("Refusing to replace an existing commit-msg hook");
    expect(readFileSync(join(hooks, "commit-msg"), "utf8")).toBe(original);
    expect(existsSync(join(hooks, "commit-msg.old"))).toBe(false);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test("hook installer succeeds in a Git repository without an existing hook", () => {
  const repo = temporaryRepo("install");
  try {
    const result = install(repo);
    expect(result.error).toBeUndefined();
    expect(result.status).toBe(0);
    expect(readFileSync(join(repo, ".git/hooks/commit-msg"), "utf8")).toContain("LEFTHOOK");
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test("a shared hook uses the committing worktree's pinned Lefthook and config", () => {
  const seed = temporaryRepo("seed");
  const worktreeA = join(tmpdir(), `rill-hooks-worktree-a-${Date.now()}`);
  const worktreeB = join(tmpdir(), `rill-hooks-worktree-b-${Date.now()}`);
  try {
    expect(git(seed, ["config", "user.name", "Test User"]).status).toBe(0);
    expect(git(seed, ["config", "user.email", "test@example.invalid"]).status).toBe(0);
    expect(
      git(seed, [
        "add",
        "package.json",
        "bun.lock",
        "packages/standard/package.json",
        "oxfmt.json",
        "lefthook.yml",
        "commitlint.config.mjs",
        "scripts/install-hooks.ts",
      ]).status,
    ).toBe(0);
    expect(git(seed, ["commit", "--quiet", "-m", "test: initialize worktrees"]).status).toBe(0);
    expect(git(seed, ["worktree", "add", "--quiet", "-b", "worktree-a", worktreeA]).status).toBe(0);
    expect(git(seed, ["worktree", "add", "--quiet", "-b", "worktree-b", worktreeB]).status).toBe(0);
    for (const repo of [worktreeA, worktreeB]) {
      const dependencies = spawnSync(BUN, ["install", "--frozen-lockfile", "--ignore-scripts"], {
        cwd: repo,
        encoding: "utf8",
      });
      expect(dependencies.status).toBe(0);
    }

    const productionConfig = readFileSync(join(ROOT, "lefthook.yml"), "utf8");
    writeFileSync(
      join(worktreeB, "lefthook.yml"),
      productionConfig.replace(
        "    commitlint:",
        "    marker:\n      run: ./write-marker {1}\n    commitlint:",
      ),
    );
    expect(git(worktreeA, ["config", "user.name", "Test User"]).status).toBe(0);
    expect(git(worktreeA, ["config", "user.email", "test@example.invalid"]).status).toBe(0);
    expect(install(worktreeA).status).toBe(0);

    const modules = resolve(realpathSync(join(worktreeA, "node_modules/lefthook")), "..");
    const aPackage = readdirSync(modules).find(
      (name) =>
        name.startsWith(`lefthook-${process.platform}-`) &&
        existsSync(join(modules, name, "bin/lefthook")),
    );
    expect(aPackage).toBeDefined();
    const aExecutable = join(modules, aPackage!, "bin/lefthook");
    const aBackup = `${aExecutable}.original`;
    renameSync(aExecutable, aBackup);
    writeFileSync(
      aExecutable,
      '#!/bin/sh\nif [ "$1" = "-h" ]; then exit 0; fi\nprintf \'worktree A Lefthook ran\\n\' >&2\nexit 93\n',
      { mode: 0o755 },
    );

    const bLauncher = join(worktreeB, "node_modules/.bin/lefthook");
    const bExecutable = realpathSync(bLauncher);
    rmSync(bLauncher);
    writeFileSync(
      bLauncher,
      `import {appendFileSync} from "node:fs"; appendFileSync("binary-marker", "B binary\\n"); await import(${JSON.stringify(bExecutable)});`,
      { mode: 0o755 },
    );
    writeFileSync(join(worktreeB, "write-marker"), "#!/bin/sh\nsed -n '1p' \"$1\" > marker\n", {
      mode: 0o755,
    });
    expect(git(worktreeB, ["config", "user.name", "Test User"]).status).toBe(0);
    expect(git(worktreeB, ["config", "user.email", "test@example.invalid"]).status).toBe(0);
    writeFileSync(join(worktreeB, "hook-input.ts"), "export {};\n");
    expect(git(worktreeB, ["add", "hook-input.ts", "write-marker", "lefthook.yml"]).status).toBe(0);

    const committed = git(worktreeB, ["commit", "-m", "test: use worktree B hooks"]);
    if (committed.status !== 0) throw new Error(committed.stdout + committed.stderr);
    expect(committed.status).toBe(0);
    expect(readFileSync(join(worktreeB, "marker"), "utf8").trim()).toBe(
      "test: use worktree B hooks",
    );
    expect(readFileSync(join(worktreeB, "binary-marker"), "utf8").trim()).toContain("B binary");
    expect(existsSync(join(worktreeA, "marker"))).toBe(false);

    expect(git(seed, ["worktree", "remove", "--force", worktreeA]).status).toBe(0);
    writeFileSync(join(worktreeB, "lefthook.yml"), productionConfig);
    const valid = git(worktreeB, ["commit", "--allow-empty", "-m", "test: valid hook message"]);
    expect(valid.status).toBe(0);

    writeFileSync(join(worktreeB, "fixture.json"), '{"enabled":true}\n');
    expect(git(worktreeB, ["add", "fixture.json"]).status).toBe(0);
    const unformatted = git(worktreeB, ["commit", "-m", "test: reject unformatted JSON"]);
    expect(unformatted.status).not.toBe(0);
    expect(unformatted.stdout + unformatted.stderr).toContain("Format issues found");
    writeFileSync(join(worktreeB, "fixture.json"), '{ "enabled": true }\n');
    expect(git(worktreeB, ["add", "fixture.json"]).status).toBe(0);
    const jsonOnly = git(worktreeB, ["commit", "-m", "test: accept formatted JSON"]);
    if (jsonOnly.status !== 0) throw new Error(jsonOnly.stdout + jsonOnly.stderr);

    const invalid = git(worktreeB, ["commit", "--allow-empty", "-m", "invalid hook message"]);
    expect(invalid.status).not.toBe(0);
    expect(invalid.stdout + invalid.stderr).toContain("type-empty");
  } finally {
    if (existsSync(worktreeA)) git(seed, ["worktree", "remove", "--force", worktreeA]);
    if (existsSync(worktreeB)) git(seed, ["worktree", "remove", "--force", worktreeB]);
    rmSync(seed, { recursive: true, force: true });
    rmSync(worktreeA, { recursive: true, force: true });
    rmSync(worktreeB, { recursive: true, force: true });
  }
});
