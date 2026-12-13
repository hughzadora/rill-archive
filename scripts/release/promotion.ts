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
 * accepted commit and whose message records the tree and evidence. The tag is
 * created only after the independent Advisor accepts an integrated candidate;
 * this module validates its shape but cannot vouch for the evidence itself.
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
  /** Contents of the release commit's subject, when one is in range. */
  releaseCommitVersion: string | null;
  /** Whether the declared acceptance evidence URL is reachable. */
  acceptanceEvidenceReachable: boolean;
  /** Whether the required checks are green on the exact head SHA. */
  checksPassed: boolean;
};

export type PromotionDecision =
  | { allow: true; reason: string }
  | { allow: false; reason: string };

const EMPTY = (value: string | null): boolean => value === null || value.trim() === "";

/** Stable, explicit refusal. The reason is shown in the guard job's log. */
function refuse(reason: string): PromotionDecision {
  return { allow: false, reason };
}

export function decidePromotion(input: PromotionInput): PromotionDecision {
  if (input.baseRef !== "refs/heads/main") return refuse("promotion requires base refs/heads/main");
  if (input.headRef !== "refs/heads/test") return refuse("promotion requires head refs/heads/test");
  if (EMPTY(input.headRepository) || input.headRepository !== input.repository) {
    return refuse("promotion requires the same repository, not a fork");
  }
  if (!/^[a-f0-9]{40}$/.test(input.headSha)) return refuse("head SHA is not a full commit id");
  if (!input.checksPassed) return refuse("required checks are not green on the exact head SHA");
  if (EMPTY(input.acceptanceCommit) || input.acceptanceCommit !== input.headSha) {
    return refuse("acceptance tag does not target the exact PR head");
  }
  if (EMPTY(input.acceptanceTree) || input.acceptanceTree !== input.headTree) {
    return refuse("acceptance tree differs from the PR head tree");
  }
  if (EMPTY(input.acceptanceEvidence) || !input.acceptanceEvidenceReachable) {
    return refuse("acceptance record has no reachable evidence URL");
  }
  if (input.mergeBase !== input.mainTip) {
    return refuse("merge base is not the current main tip");
  }
  if (input.mergeHead !== input.headSha) return refuse("merge does not carry the accepted head commit");
  if (input.mainTree === input.headTree) return refuse("main and test already have the same tree");
  if (input.releaseCommitVersion === null) return refuse("no release commit is present in the accepted tree");
  return { allow: true, reason: `accepted ${input.headSha} is promoted from test` };
}
