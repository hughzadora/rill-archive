import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "bun:test";

const TIDY = join(process.cwd(), "scripts/tidy-repository.ts");

function run(args: string[], cwd: string) {
  return spawnSync(process.execPath, [TIDY, ...args], { cwd, encoding: "utf8" });
}

function commit(root: string, files: Record<string, string>, message: string) {
  for (const [path, content] of Object.entries(files)) {
    const file = join(root, path);
    mkdirSync(join(file, ".."), { recursive: true });
    writeFileSync(file, content);
  }
  execFileSync("git", ["add", "."], { cwd: root });
  execFileSync("git", ["commit", "-m", message], { cwd: root });
}

function at(root: string, ...args: string[]) {
  return execFileSync("git", args, { cwd: root, encoding: "utf8" });
}

// Fixture repos carry their own identity: CI runners have no global git user,
// and both commit and merge need one.
function initRepo(root: string) {
  execFileSync("git", ["init", "-q", "-b", "test"], { cwd: root });
  at(root, "config", "user.name", "tidy");
  at(root, "config", "user.email", "tidy@example.invalid");
}

test("tidy removes merged worktrees and branches, protects live work, and always protects the session's own worktree", () => {
  const root = mkdtempSync(join(tmpdir(), "rill-tidy-"));
  try {
    initRepo(root);
    commit(root, { "README.md": "# t\n" }, "init");
    execFileSync("git", ["worktree", "add", "-b", "feature/merged", join(root, "wt-merged")], {
      cwd: root,
    });
    commit(join(root, "wt-merged"), { "a.md": "a\n" }, "merged work");
    at(root, "merge", "-q", "--no-ff", "-m", "merge feature", "feature/merged");
    execFileSync("git", ["worktree", "add", "--detach", join(root, "wt-live"), "feature/merged"], {
      cwd: root,
    });
    writeFileSync(join(root, "wt-live", "wip.md"), "uncommitted\n");
    execFileSync("git", ["worktree", "add", "-b", "feature/unmerged", join(root, "wt-unmerged")], {
      cwd: root,
    });
    commit(join(root, "wt-unmerged"), { "b.md": "b\n" }, "unmerged work");
    execFileSync("git", ["worktree", "add", "-b", "feature/wip", join(root, "wt-wip")], {
      cwd: root,
    });
    writeFileSync(join(root, "wt-wip", "wip.md"), "uncommitted\n");

    const result = run(["--base", "test", "--root", root], root);
    expect(result.status).toBe(0);

    expect(
      execFileSync("git", ["worktree", "list", "--porcelain"], { cwd: root, encoding: "utf8" }),
    ).not.toContain("wt-merged");
    expect(
      execFileSync("git", ["branch", "--format", "%(refname:short)"], {
        cwd: root,
        encoding: "utf8",
      }),
    ).not.toContain("feature/merged");
    // unmerged work is reported, never removed
    expect(result.stdout).toContain("feature/unmerged");
    expect(
      execFileSync("git", ["branch", "--format", "%(refname:short)"], {
        cwd: root,
        encoding: "utf8",
      }),
    ).toContain("feature/unmerged");
    expect(
      execFileSync("git", ["worktree", "list", "--porcelain"], { cwd: root, encoding: "utf8" }),
    ).toContain("wt-unmerged");
    // uncommitted work survives untouched
    expect(
      execFileSync("git", ["worktree", "list", "--porcelain"], { cwd: root, encoding: "utf8" }),
    ).toContain("wt-wip");
    expect(execFileSync("test", ["-f", join(root, "wt-wip", "wip.md")])).toBeTruthy();
    // protected branches survive
    expect(
      execFileSync("git", ["branch", "--format", "%(refname:short)"], {
        cwd: root,
        encoding: "utf8",
      }),
    ).toContain("test");
    // the worktree the command itself runs in is never removed
    const selfRoot = mkdtempSync(join(tmpdir(), "rill-tidy-self-"));
    initRepo(selfRoot);
    commit(selfRoot, { "README.md": "# t\n" }, "init");
    execFileSync("git", ["worktree", "add", "-b", "feature/self", join(selfRoot, "wt")], {
      cwd: selfRoot,
    });
    commit(join(selfRoot, "wt"), { "c.md": "c\n" }, "merged work");
    at(selfRoot, "merge", "-q", "--no-ff", "-m", "merge self", "feature/self");
    const self = run(["--base", "test", "--root", selfRoot], join(selfRoot, "wt"));
    expect(self.status).toBe(0);
    expect(
      execFileSync("git", ["worktree", "list", "--porcelain"], { cwd: selfRoot, encoding: "utf8" }),
    ).toContain(join(selfRoot, "wt"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("tidy removes a branch whose commits landed as a squash merge", () => {
  const root = mkdtempSync(join(tmpdir(), "rill-tidy-squash-"));
  try {
    initRepo(root);
    commit(root, { "README.md": "# t\n" }, "init");
    execFileSync("git", ["worktree", "add", "-b", "feature/squashed", join(root, "wt")], {
      cwd: root,
    });
    commit(join(root, "wt"), { "a.md": "a\n" }, "squashed work");
    // A squash merge produces a new commit with the same tree and no parent
    // link to the branch, so the branch is not an ancestor of the base.
    at(root, "merge", "--squash", "-q", "feature/squashed");
    at(root, "commit", "-q", "-m", "squashed work (#1)");
    execFileSync("git", ["worktree", "remove", join(root, "wt")], { cwd: root });
    expect(
      spawnSync("git", ["merge-base", "--is-ancestor", "feature/squashed", "test"], {
        cwd: root,
      }).status,
    ).not.toBe(0);

    const result = run(["--base", "test", "--root", root], root);
    expect(result.status).toBe(0);
    expect(
      execFileSync("git", ["branch", "--format", "%(refname:short)"], {
        cwd: root,
        encoding: "utf8",
      }),
    ).not.toContain("feature/squashed");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("tidy keeps a branch with a commit the base does not carry", () => {
  const root = mkdtempSync(join(tmpdir(), "rill-tidy-partial-"));
  try {
    initRepo(root);
    commit(root, { "README.md": "# t\n" }, "init");
    execFileSync("git", ["worktree", "add", "-b", "feature/partial", join(root, "wt")], {
      cwd: root,
    });
    commit(join(root, "wt"), { "a.md": "a\n" }, "landed work");
    at(root, "merge", "--squash", "-q", "feature/partial");
    at(root, "commit", "-q", "-m", "landed work (#1)");
    commit(join(root, "wt"), { "b.md": "b\n" }, "work not yet merged");
    execFileSync("git", ["worktree", "remove", join(root, "wt")], { cwd: root });

    const result = run(["--base", "test", "--root", root], root);
    expect(result.status).toBe(0);
    expect(
      execFileSync("git", ["branch", "--format", "%(refname:short)"], {
        cwd: root,
        encoding: "utf8",
      }),
    ).toContain("feature/partial");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("tidy defaults to origin/test when no base is given", () => {
  const root = mkdtempSync(join(tmpdir(), "rill-tidy-default-"));
  try {
    initRepo(root);
    commit(root, { "README.md": "# t\n" }, "init");
    const init = at(root, "rev-parse", "HEAD").trim();
    execFileSync("git", ["worktree", "add", "-b", "feature/default", join(root, "wt")], {
      cwd: root,
    });
    commit(join(root, "wt"), { "a.md": "a\n" }, "work");
    at(root, "merge", "-q", "--no-ff", "-m", "merge default", "feature/default");
    at(root, "update-ref", "refs/remotes/origin/test", "HEAD");
    // The checkout is not on the base branch, as in a repository whose root
    // checkout sits on another line of work.
    at(root, "switch", "-q", "-c", "legacy", init);

    const result = run(["--root", root], root);
    expect(result.status).toBe(0);
    expect(result.stdout).not.toContain("not merged into --root");
    expect(
      execFileSync("git", ["worktree", "list", "--porcelain"], { cwd: root, encoding: "utf8" }),
    ).not.toContain(join(root, "wt"));
    expect(
      execFileSync("git", ["branch", "--format", "%(refname:short)"], {
        cwd: root,
        encoding: "utf8",
      }),
    ).not.toContain("feature/default");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
