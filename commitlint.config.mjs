import { execFileSync } from "node:child_process";

// The commit policy starts when commitlint's own configuration was introduced.
// Commits authored before that moment are outside it: they are already
// published, and branch protection forbids rewriting them. Their messages are
// read from history rather than listed, so the exempt set is derived and can
// only hold commits that predate the policy.
//
// commitlint hands `ignores` the message, not the commit id, so the message is
// the identity available here. A later commit that reuses one of these messages
// verbatim would also be skipped; that is a lint gap, not a gate.
function prePolicyMessages() {
  try {
    const introduced = execFileSync(
      "git",
      ["log", "-1", "--diff-filter=A", "--format=%cI", "--", "commitlint.config.mjs"],
      { encoding: "utf8" },
    ).trim();
    if (introduced === "") return new Set();
    const log = execFileSync("git", ["log", `--before=${introduced}`, "--format=%B%x00", "--all"], {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    });
    return new Set(
      log
        .split("\0")
        .map((message) => message.trim())
        .filter(Boolean),
    );
  } catch {
    // Without history the policy still applies to every commit commitlint sees.
    return new Set();
  }
}

const beforePolicy = prePolicyMessages();

export default {
  extends: ["@commitlint/config-conventional"],
  ignores: [(message) => beforePolicy.has(message.trim())],
};
