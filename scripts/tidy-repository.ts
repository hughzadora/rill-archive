import { execFileSync, spawnSync } from "node:child_process";
import { rmSync } from "node:fs";
import { resolve } from "node:path";

const args = process.argv.slice(2);
function flag(name: string): string | undefined {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? resolve(args[index + 1]) : undefined;
}
function rawFlag(name: string): string | undefined {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
}
const root = flag("--root") ?? process.cwd();
const base = rawFlag("--base") ?? "origin/test";
const protectedBranches = new Set(["main", "test"]);

const git = (gitArgs: string[], cwd: string = root) =>
  execFileSync("git", gitArgs, { cwd, encoding: "utf8" }).trim();
const gitOk = (gitArgs: string[], cwd: string = root) =>
  spawnSync("git", gitArgs, { cwd, encoding: "utf8" }).status === 0;
const worktrees = () =>
  git(["worktree", "list", "--porcelain"])
    .split("\n")
    .filter((line) => line.startsWith("worktree "))
    .map((line) => line.slice("worktree ".length));

// A pull request lands as a squash commit, so its branch is never an ancestor
// of the base. `git cherry` compares the patches instead: a commit whose
// change is already upstream is marked "-". A branch is landed when it is an
// ancestor or every one of its commits is patch-equivalent to the base.
const landed = (rev: string, cwd: string = root) => {
  if (gitOk(["merge-base", "--is-ancestor", rev, base], cwd)) return true;
  const result = spawnSync("git", ["cherry", base, rev], { cwd, encoding: "utf8" });
  if (result.status !== 0) return false;
  return !result.stdout.split("\n").some((line) => line.startsWith("+"));
};

let actions = 0;
const runFrom = resolve(process.cwd());
for (const path of worktrees()) {
  if (resolve(path) === runFrom || resolve(path) === resolve(root)) {
    continue; // never remove the checkout this command runs in or the audited root
  }
  const branch = git(["branch", "--show-current"], path);
  const detached = branch.length === 0;
  const merged =
    (detached && landed("HEAD", path)) ||
    (!detached && !protectedBranches.has(branch) && landed(branch, path));
  if (!merged) {
    console.log(`keep ${path} (${branch || "detached HEAD"}): not merged into ${base}`);
    continue;
  }
  if (detached) {
    console.log(`keep ${path} (detached HEAD): merged but not owned by a branch`);
    continue;
  }
  const status = git(["status", "--porcelain"], path);
  if (status.length > 0) {
    console.log(`keep ${path} (${branch}): uncommitted changes`);
    continue;
  }
  rmSync(path, { recursive: true, force: true });
  git(["worktree", "prune"]);
  console.log(`removed worktree ${path} (${branch})`);
  actions++;
}

const self = git(["branch", "--show-current"]);
for (const branch of git(["branch", "--format", "%(refname:short)"]).split("\n")) {
  if (protectedBranches.has(branch) || branch === self) continue;
  if (!landed(branch)) continue;
  const occupied = worktrees().some((path) => git(["branch", "--show-current"], path) === branch);
  if (occupied) continue;
  // The landed check above is the guard: `git branch -d` would compare with
  // HEAD, which is not necessarily the base branch in this checkout.
  try {
    git(["branch", "-D", branch]);
    console.log(`deleted merged branch ${branch}`);
    actions++;
  } catch {
    console.log(`keep branch ${branch}: delete refused`);
  }
}
for (const path of worktrees()) {
  const branch = git(["branch", "--show-current"], path);
  if (branch && !protectedBranches.has(branch) && !landed(branch)) {
    console.log(`unmerged worktree ${path} (${branch}) left in place`);
  }
}

if (actions === 0) console.log("nothing to tidy");
