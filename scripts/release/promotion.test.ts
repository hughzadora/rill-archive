import { describe, expect, test } from "bun:test";
import { decidePromotion, type PromotionInput } from "./promotion";

const SHA = "0123456789abcdef0123456789abcdef01234567";
const OTHER = "fedcba9876543210fedcba9876543210fedcba98";

function input(overrides: Partial<PromotionInput> = {}): PromotionInput {
  return {
    baseRef: "refs/heads/main",
    headRef: "refs/heads/test",
    headRepository: "hughzadora/rill-framework",
    repository: "hughzadora/rill-framework",
    headSha: SHA,
    acceptanceCommit: SHA,
    acceptanceTree: "tree-accepted",
    acceptanceEvidence: "https://example.test/acceptance",
    acceptanceEvidenceReachable: true,
    headTree: "tree-accepted",
    mainTree: "tree-main",
    mainTip: OTHER,
    mergeBase: OTHER,
    mergeHead: SHA,
    candidateVersion: "0.5.2",
    acceptanceVersion: "0.5.2",
    previousVersion: "0.5.1",
    requiredChecks: { verify: "success", "analyze (javascript-typescript)": "success" },
    ...overrides,
  };
}

describe("decidePromotion", () => {
  test("allows an accepted same-repository test promotion", () => {
    expect(decidePromotion(input()).allow).toBe(true);
  });

  test("refuses a task branch or fork targeting main", () => {
    expect(decidePromotion(input({ headRef: "refs/heads/fix/task" }))).toMatchObject({ allow: false });
    expect(decidePromotion(input({ headRepository: "fork/rill-framework" }))).toMatchObject({ allow: false });
    expect(decidePromotion(input({ baseRef: "refs/heads/test" }))).toMatchObject({ allow: false });
  });

  test("accepts one successful run of each required check alongside push runs", () => {
    expect(
      decidePromotion(
        input({
          requiredChecks: {
            verify: "success",
            "analyze (javascript-typescript)": "success",
          },
        }),
      ).allow,
    ).toBe(true);
  });

  test("refuses an unaccepted, stale, or unverified head", () => {
    expect(decidePromotion(input({ acceptanceCommit: null }))).toMatchObject({ allow: false });
    expect(decidePromotion(input({ acceptanceCommit: OTHER }))).toMatchObject({ allow: false });
    expect(decidePromotion(input({ acceptanceTree: "tree-old" }))).toMatchObject({ allow: false });
    expect(decidePromotion(input({ acceptanceEvidence: "" }))).toMatchObject({ allow: false });
    expect(decidePromotion(input({ acceptanceEvidenceReachable: false }))).toMatchObject({ allow: false });
    expect(decidePromotion(input({ requiredChecks: {} }))).toMatchObject({ allow: false });
    expect(decidePromotion(input({ requiredChecks: { verify: "success" } }))).toMatchObject({ allow: false });
    expect(
      decidePromotion(input({ requiredChecks: { verify: "pending", "analyze (javascript-typescript)": "success" } })),
    ).toMatchObject({ allow: false });
  });

  test("refuses a merge that does not carry exactly the accepted tree", () => {
    expect(decidePromotion(input({ mergeBase: SHA }))).toMatchObject({ allow: false });
    expect(decidePromotion(input({ mergeHead: OTHER }))).toMatchObject({ allow: false });
    expect(decidePromotion(input({ mainTree: "tree-accepted" }))).toMatchObject({ allow: false });
  });

  test("refuses a candidate without a newer version recorded in acceptance", () => {
    expect(decidePromotion(input({ candidateVersion: "0.5.1" }))).toMatchObject({ allow: false });
    expect(decidePromotion(input({ acceptanceVersion: null }))).toMatchObject({ allow: false });
    expect(decidePromotion(input({ acceptanceVersion: "0.5.3" }))).toMatchObject({ allow: false });
  });
});
