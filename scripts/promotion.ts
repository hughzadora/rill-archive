/**
 * Decide whether a pull request may promote an accepted `test` revision to
 * `main`.
 *
 * Branch names alone are not evidence: a task branch can target `main`, a fork
 * can claim the same head SHA, and an accepted SHA can go stale when `test`
 * moves on. This module keeps the decision pure so every refusal is testable
 * without opening a real pull request or creating a production tag.
 *
 * Acceptance is an annotated `acceptance/<sha>` tag whose target is the exact
 * accepted commit and whose message records the tree, the version and a single
 * evidence URL. The tag is created only after independent review accepts an
 * integrated candidate; this module validates its shape but cannot vouch for
 * the evidence itself.
 */
export type PromotionInput = {
  baseRef: string;
  headRef: string;
  headRepository: string;
  repository: string;
  headSha: string;
  /** Target commit of the acceptance tag, when the tag exists. */
  acceptanceCommit: string | null;
  /** Tree recorded in the acceptance tag message. */
  acceptanceTree: string | null;
  /** Evidence URL recorded in the acceptance tag message. */
  acceptanceEvidence: string | null;
  /** Whether the evidence URL answered an unauthenticated request. */
  acceptanceEvidenceReachable: boolean;
  /** Tree of the PR head (the accepted `test` tip). */
  headTree: string;
  /** Tree of the current `main` tip. */
  mainTree: string;
  /** SHA of the current `main` tip. */
  mainTip: string;
  /**
   * Merge base of the current `main` tip and the PR head. It must equal the
   * `main` tip: a promotion is only a clean merge of `test` into `main` when
   * `main` is already contained in the promoted head.
   */
  mergeBase: string;
  /** Version in the candidate's authoritative plugin manifest. */
  candidateVersion: string;
  /** Version named in the acceptance tag message. */
  acceptanceVersion: string | null;
  /**
   * Commit that marks where the rebuild began, from the `legacy/pre-rebuild-*`
   * tag, or null when the tag is missing.
   */
  boundaryCommit: string | null;
  /**
   * Whether that boundary commit is an ancestor of the PR head. A promotion
   * must carry the rebuilt history, not a branch that forked before it.
   */
  boundaryIsAncestor: boolean;
  /** Required checks on the exact head SHA, keyed by check name. */
  requiredChecks: Readonly<Record<string, "success" | "failure" | "pending">>;
};

export type PromotionDecision = { allow: true; reason: string } | { allow: false; reason: string };

/** One `acceptance/*` tag as git reports it. */
export type AcceptanceRecord = {
  name: string;
  /** Object type of the tag ref: `tag` for annotated, `commit` for lightweight. */
  objectType: string;
  /** Commit the tag resolves to, peeled through the annotated tag object. */
  commit: string;
  /** Full tag message. */
  message: string;
};

export type AcceptanceSelection =
  | { ok: true; name: string; tree: string; version: string; evidence: string }
  | { ok: false; reason: string };

/**
 * Find the acceptance record for `headSha` by what the record targets, not by
 * its name. Tags are immutable, so a record created with the wrong target can
 * never be renamed or moved; a corrected record for the same commit must carry
 * a distinct name. Two well-formed records for one commit are ambiguous and
 * refused rather than guessed.
 */
export function selectAcceptanceRecord(
  records: readonly AcceptanceRecord[],
  headSha: string,
): AcceptanceSelection {
  const targeting = records.filter(
    (record) => record.objectType === "tag" && record.commit === headSha,
  );
  if (targeting.length === 0)
    return { ok: false, reason: `no annotated acceptance record targets ${headSha}` };
  if (targeting.length > 1) {
    return {
      ok: false,
      reason: `more than one acceptance record targets ${headSha}: ${targeting.map((r) => r.name).join(", ")}`,
    };
  }
  const record = targeting[0]!;
  const field = (label: string): string | null => {
    const lines = record.message.split("\n").filter((line) => line.startsWith(`${label}: `));
    return lines.length > 0 ? lines[lines.length - 1]!.slice(label.length + 2).trim() : null;
  };
  const tree = field("Tree");
  const version = field("Version");
  const evidence = field("Evidence");
  if (!tree || !version || !evidence) {
    return {
      ok: false,
      reason: `acceptance record ${record.name} is missing Tree:, Version: or Evidence:`,
    };
  }
  return { ok: true, name: record.name, tree, version, evidence };
}

const EMPTY = (value: string | null): boolean => value === null || value.trim() === "";

/**
 * The guard fetches the record's evidence with `curl`, so `Evidence:` must hold
 * exactly one http(s) URL. Prose, a second URL or surrounding whitespace makes
 * the fetch fail; because acceptance tags are immutable, a malformed record
 * permanently blocks its commit. Reject the shape before a tag is created.
 */
export function isEvidenceUrl(value: string | null): boolean {
  return value !== null && /^https?:\/\/[^\s]+$/.test(value);
}

/** Stable, explicit refusal. The reason is shown in the guard job's log. */
function refuse(reason: string): PromotionDecision {
  return { allow: false, reason };
}

const REQUIRED_CHECK_NAMES = ["verify", "analyze (javascript-typescript)"] as const;

/** One check run as the GitHub API reports it. */
export type CheckRun = { name: string; status: string; conclusion: string | null };

/**
 * Collapse the check runs for a commit into one state per name. A branch tip
 * can carry both push and pull-request runs for the same check name: one
 * successful run is enough, and a later successful run replaces an earlier
 * failure. A run that has not completed contributes nothing.
 */
export function summarizeCheckRuns(
  runs: readonly CheckRun[],
): Record<string, "success" | "failure" | "pending"> {
  const summary: Record<string, "success" | "failure" | "pending"> = {};
  for (const run of runs) {
    if (run.status !== "completed") continue;
    if (summary[run.name] === "success") continue;
    summary[run.name] =
      run.conclusion === "success" || run.conclusion === "failure" ? run.conclusion : "pending";
  }
  return summary;
}

function requiredChecksPassed(input: PromotionInput): boolean {
  return REQUIRED_CHECK_NAMES.every((name) => input.requiredChecks[name] === "success");
}

/**
 * The version comparison this guard used to make is gone with the old version
 * authority. Numbering restarted at `0.0.x` on the Owner's decision, so a
 * candidate is no longer "newer" than the last tag on `main`; comparing them
 * would refuse every promotion. The guarantee it carried — that `main` receives
 * the rebuilt history and not a side branch — is now structural: the
 * `legacy/pre-rebuild-*` boundary must be an ancestor of the promoted commit.
 * The acceptance record still has to name the candidate's own version.
 */
export function decidePromotion(input: PromotionInput): PromotionDecision {
  const refusals: Array<[boolean, string]> = [
    [input.baseRef !== "refs/heads/main", "promotion requires base refs/heads/main"],
    [input.headRef !== "refs/heads/test", "promotion requires head refs/heads/test"],
    [
      EMPTY(input.headRepository) || input.headRepository !== input.repository,
      "promotion requires the same repository, not a fork",
    ],
    [/^[a-f0-9]{40}$/.test(input.headSha) === false, "head SHA is not a full commit id"],
    [!requiredChecksPassed(input), "required checks are not green on the exact head SHA"],
    [
      EMPTY(input.acceptanceCommit) || input.acceptanceCommit !== input.headSha,
      "acceptance tag does not target the exact PR head",
    ],
    [
      EMPTY(input.acceptanceTree) || input.acceptanceTree !== input.headTree,
      "acceptance tree differs from the PR head tree",
    ],
    [
      !isEvidenceUrl(input.acceptanceEvidence),
      "acceptance record evidence must be a single http(s) URL",
    ],
    [!input.acceptanceEvidenceReachable, "acceptance record has no reachable evidence URL"],
    [EMPTY(input.boundaryCommit), "the rebuild boundary tag is missing"],
    [!input.boundaryIsAncestor, "the promoted commit does not carry the rebuilt history"],
    [input.mergeBase !== input.mainTip, "the PR head does not contain the current main tip"],
    [input.mainTree === input.headTree, "main and test already have the same tree"],
    [
      input.acceptanceVersion !== input.candidateVersion,
      "acceptance record does not name the candidate version",
    ],
  ];
  const refused = refusals.find(([condition]) => condition);
  if (refused) return refuse(refused[1]);
  return {
    allow: true,
    reason: `accepted ${input.headSha} version ${input.candidateVersion} is promoted from test`,
  };
}
