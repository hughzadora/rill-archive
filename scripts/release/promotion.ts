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
 * evidence URL. The tag is created only after the independent Advisor accepts
 * an integrated candidate; this module validates its shape but cannot vouch
 * for the evidence itself.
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
  /** Tree of the PR head (the accepted `test` tip). */
  headTree: string;
  /** SHA of the current `main` tip, which must be the merge's first parent. */
  mainTip: string;
  /** Tree of the current `main` tip. */
  mainTree: string;
  /** SHA of the first parent of the proposed promotion merge. */
  mergeBase: string;
  /** Exact commit proposed as the merge's second parent. */
  mergeHead: string;
  /** Version in the candidate's authoritative plugin manifest. */
  candidateVersion: string;
  /** Version named in the acceptance tag message. */
  acceptanceVersion: string | null;
  /** Previous formal release version, from the latest version tag. */
  previousVersion: string | null;
  /** Required checks on the exact head SHA, keyed by check name. */
  requiredChecks: Readonly<Record<string, "success" | "failure" | "pending">>;
};

export type PromotionDecision =
  | { allow: true; reason: string }
  | { allow: false; reason: string };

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
export function selectAcceptanceRecord(records: readonly AcceptanceRecord[], headSha: string): AcceptanceSelection {
  const targeting = records.filter((record) => record.objectType === "tag" && record.commit === headSha);
  if (targeting.length === 0) return { ok: false, reason: `no annotated acceptance record targets ${headSha}` };
  if (targeting.length > 1) {
    return { ok: false, reason: `more than one acceptance record targets ${headSha}: ${targeting.map((r) => r.name).join(", ")}` };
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
    return { ok: false, reason: `acceptance record ${record.name} is missing Tree:, Version: or Evidence:` };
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

function requiredChecksPassed(input: PromotionInput): boolean {
  // A branch tip can carry both push and pull-request runs for the same check
  // name. One successful run of each required check is enough; a failed run
  // does not erase a later successful run, but no evidence does.
  return REQUIRED_CHECK_NAMES.every((name) => input.requiredChecks[name] === "success");
}

function isNewer(candidate: string, previous: string | null): boolean {
  const parts = (value: string) => value.split(".").map((part) => BigInt(part));
  if (!/^\d+\.\d+\.\d+$/.test(candidate) || (previous !== null && !/^\d+\.\d+\.\d+$/.test(previous))) return false;
  const [a, b, c] = parts(candidate);
  const key = (x: bigint, y: bigint, z: bigint) => x * 1000000000000n * 1000000000000n + y * 1000000000000n + z;
  return previous === null || key(a, b, c) > key(...(parts(previous) as [bigint, bigint, bigint]));
}

export function decidePromotion(input: PromotionInput): PromotionDecision {
  if (input.baseRef !== "refs/heads/main") return refuse("promotion requires base refs/heads/main");
  if (input.headRef !== "refs/heads/test") return refuse("promotion requires head refs/heads/test");
  if (EMPTY(input.headRepository) || input.headRepository !== input.repository) {
    return refuse("promotion requires the same repository, not a fork");
  }
  if (!/^[a-f0-9]{40}$/.test(input.headSha)) return refuse("head SHA is not a full commit id");
  if (!requiredChecksPassed(input)) return refuse("required checks are not green on the exact head SHA");
  if (EMPTY(input.acceptanceCommit) || input.acceptanceCommit !== input.headSha) {
    return refuse("acceptance tag does not target the exact PR head");
  }
  if (EMPTY(input.acceptanceTree) || input.acceptanceTree !== input.headTree) {
    return refuse("acceptance tree differs from the PR head tree");
  }
  if (!isEvidenceUrl(input.acceptanceEvidence)) {
    return refuse("acceptance record evidence must be a single http(s) URL");
  }
  if (!input.acceptanceEvidenceReachable) {
    return refuse("acceptance record has no reachable evidence URL");
  }
  if (input.mergeBase !== input.mainTip) {
    return refuse("merge base is not the current main tip");
  }
  if (input.mergeHead !== input.headSha) return refuse("merge does not carry the accepted head commit");
  if (input.mainTree === input.headTree) return refuse("main and test already have the same tree");
  if (!isNewer(input.candidateVersion, input.previousVersion)) {
    return refuse("candidate version is not newer than the previous formal release");
  }
  if (input.acceptanceVersion !== input.candidateVersion) {
    return refuse("acceptance record does not name the candidate version");
  }
  return { allow: true, reason: `accepted ${input.headSha} version ${input.candidateVersion} is promoted from test` };
}
