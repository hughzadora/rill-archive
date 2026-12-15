import { describe, expect, test } from "bun:test";
import {
  decidePromotion,
  isEvidenceUrl,
  selectAcceptanceRecord,
  summarizeCheckRuns,
  type AcceptanceRecord,
  type PromotionInput,
} from "./promotion";

const SHA = "0123456789abcdef0123456789abcdef01234567";
const OTHER = "fedcba9876543210fedcba9876543210fedcba98";
const BOUNDARY = "aaaabbbbccccddddeeeeffff0000111122223333";

function input(overrides: Partial<PromotionInput> = {}): PromotionInput {
  return {
    baseRef: "refs/heads/main",
    headRef: "refs/heads/test",
    headRepository: "hughzadora/rill",
    repository: "hughzadora/rill",
    headSha: SHA,
    acceptanceCommit: SHA,
    acceptanceTree: "tree-accepted",
    acceptanceEvidence: "https://example.test/acceptance",
    acceptanceEvidenceReachable: true,
    headTree: "tree-accepted",
    mainTree: "tree-main",
    mainTip: OTHER,
    mergeBase: OTHER,
    candidateVersion: "0.0.33",
    acceptanceVersion: "0.0.33",
    boundaryCommit: BOUNDARY,
    boundaryIsAncestor: true,
    requiredChecks: { verify: "success", "analyze (javascript-typescript)": "success" },
    ...overrides,
  };
}

describe("decidePromotion", () => {
  test("allows an accepted same-repository test promotion", () => {
    expect(decidePromotion(input()).allow).toBe(true);
  });

  test("refuses a task branch or fork targeting main", () => {
    expect(decidePromotion(input({ headRef: "refs/heads/fix/task" }))).toMatchObject({
      allow: false,
    });
    expect(decidePromotion(input({ headRepository: "fork/rill-framework" }))).toMatchObject({
      allow: false,
    });
    expect(decidePromotion(input({ baseRef: "refs/heads/test" }))).toMatchObject({ allow: false });
  });

  test("collapses duplicate check runs to one state per name", () => {
    const runs = [
      { name: "verify", status: "completed", conclusion: "failure" },
      { name: "verify", status: "completed", conclusion: "success" },
      { name: "analyze (javascript-typescript)", status: "in_progress", conclusion: null },
      { name: "analyze (javascript-typescript)", status: "completed", conclusion: "success" },
      { name: "verify", status: "in_progress", conclusion: null },
    ];
    expect(summarizeCheckRuns(runs)).toEqual({
      verify: "success",
      "analyze (javascript-typescript)": "success",
    });
    // A completed failure with no later success is not green.
    expect(summarizeCheckRuns(runs.slice(0, 1)).verify).toBe("failure");
    // An unfinished run alone is no evidence at all.
    expect(summarizeCheckRuns(runs.slice(2, 3))).toEqual({});
  });

  test("refuses an unaccepted, stale, or unverified head", () => {
    expect(decidePromotion(input({ acceptanceCommit: null }))).toMatchObject({ allow: false });
    expect(decidePromotion(input({ acceptanceCommit: OTHER }))).toMatchObject({ allow: false });
    expect(decidePromotion(input({ acceptanceTree: "tree-old" }))).toMatchObject({ allow: false });
    expect(decidePromotion(input({ acceptanceEvidence: "" }))).toMatchObject({ allow: false });
    expect(
      decidePromotion(
        input({ acceptanceEvidence: "https://example.test/acceptance + local checks" }),
      ),
    ).toMatchObject({ allow: false });
    expect(decidePromotion(input({ acceptanceEvidenceReachable: false }))).toMatchObject({
      allow: false,
    });
    expect(decidePromotion(input({ requiredChecks: {} }))).toMatchObject({ allow: false });
    expect(decidePromotion(input({ requiredChecks: { verify: "success" } }))).toMatchObject({
      allow: false,
    });
    expect(
      decidePromotion(
        input({
          requiredChecks: { verify: "pending", "analyze (javascript-typescript)": "success" },
        }),
      ),
    ).toMatchObject({ allow: false });
  });

  test("refuses a head that does not contain the current main tip", () => {
    expect(decidePromotion(input({ mergeBase: SHA }))).toMatchObject({ allow: false });
    expect(decidePromotion(input({ mainTree: "tree-accepted" }))).toMatchObject({ allow: false });
  });

  test("refuses a candidate whose acceptance record names another version", () => {
    expect(decidePromotion(input({ acceptanceVersion: null }))).toMatchObject({ allow: false });
    expect(decidePromotion(input({ acceptanceVersion: "0.0.34" }))).toMatchObject({ allow: false });
  });

  test("refuses a promotion that does not carry the rebuilt history", () => {
    expect(decidePromotion(input({ boundaryCommit: null }))).toMatchObject({ allow: false });
    expect(decidePromotion(input({ boundaryIsAncestor: false }))).toMatchObject({ allow: false });
  });
});

const MESSAGE = [
  "Independent review acceptance: rebuild candidate",
  "",
  "Tree: tree-accepted",
  "",
  "Version: 0.0.33",
  "",
  "Evidence: https://example.test/acceptance",
].join("\n");

function record(overrides: Partial<AcceptanceRecord> = {}): AcceptanceRecord {
  return {
    name: `acceptance/${SHA}`,
    objectType: "tag",
    commit: SHA,
    message: MESSAGE,
    ...overrides,
  };
}

describe("selectAcceptanceRecord", () => {
  test("selects a record by the commit it targets, whatever its name", () => {
    const selection = selectAcceptanceRecord([record({ name: `acceptance/${SHA}-r2` })], SHA);
    expect(selection).toMatchObject({
      ok: true,
      name: `acceptance/${SHA}-r2`,
      tree: "tree-accepted",
      version: "0.0.33",
    });
  });

  test("ignores records that target another commit, even under the expected name", () => {
    expect(selectAcceptanceRecord([record({ commit: OTHER })], SHA)).toMatchObject({ ok: false });
  });

  test("refuses a lightweight tag and a record missing its evidence lines", () => {
    expect(selectAcceptanceRecord([record({ objectType: "commit" })], SHA)).toMatchObject({
      ok: false,
    });
    expect(
      selectAcceptanceRecord([record({ message: "Tree: tree-accepted\nVersion: 0.0.33" })], SHA),
    ).toMatchObject({ ok: false });
  });

  test("refuses two records targeting the same commit instead of guessing", () => {
    expect(
      selectAcceptanceRecord([record(), record({ name: `acceptance/${SHA}-r2` })], SHA),
    ).toMatchObject({
      ok: false,
    });
  });
});

describe("isEvidenceUrl", () => {
  test("accepts exactly one http(s) URL", () => {
    expect(isEvidenceUrl("https://github.com/hughzadora/rill/issues/192")).toBe(true);
    expect(isEvidenceUrl("http://example.test/evidence")).toBe(true);
  });

  test("refuses prose, extra URLs, whitespace and non-http schemes", () => {
    for (const value of [
      "https://github.com/hughzadora/rill/pull/140 + local checks",
      "https://example.test/a https://example.test/b",
      " https://example.test/a",
      "https://example.test/a\n",
      "ftp://example.test/a",
      "example.test/a",
      "",
      null,
    ]) {
      expect(isEvidenceUrl(value)).toBe(false);
    }
  });
});
