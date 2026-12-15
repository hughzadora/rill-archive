import { execFileSync } from "node:child_process";

// The commit policy starts when commitlint's own configuration was introduced.
// Commits authored before that moment are outside it: they are already
// published, and branch protection forbids rewriting them.
//
// The boundary is ancestry, not a timestamp. Committer dates are set by whoever
// makes the commit, so a date filter would exempt any new commit that merely
// claims an old date. Here the policy commit's identity is fixed and only
// commits that are not its descendants are exempt.
//
// commitlint hands `ignores` the message, not the commit id, so the message is
// the identity available here. A message is exempt only when no governed commit
// carries it, so a later commit that reuses a pre-policy message verbatim is
// still linted.
function exemptMessages() {
  const empty = new Set();
  try {
    const policy = execFileSync(
      "git",
      ["log", "-1", "--diff-filter=A", "--format=%H", "--", "commitlint.config.mjs"],
      { encoding: "utf8" },
    ).trim();
    if (policy === "") return empty;
    const messages = (args) =>
      execFileSync("git", [...args, "--format=%B%x00"], {
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
      })
        .split("\0")
        .map((message) => message.trim())
        .filter(Boolean);
    const governed = new Set(messages(["log", "--all", "--ancestry-path", `^${policy}`]));
    return new Set(messages(["log", "--all"]).filter((message) => !governed.has(message)));
  } catch {
    // Without history the policy still applies to every commit commitlint sees.
    return empty;
  }
}

const exempt = exemptMessages();

export default {
  extends: ["@commitlint/config-conventional"],
  ignores: [(message) => exempt.has(message.trim())],
};
