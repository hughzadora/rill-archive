import { expect, test } from "bun:test";
import { createStandard, mandatoryTools, ToolchainSchema } from "../src/index";

const disabled = {
  web: true,
  api: false,
  storage: false,
  pagination: false,
  cli: false,
  claudePlugin: false,
  compiler: false,
  standard: false,
} as const;
const enabled = {
  ...disabled,
  api: { prefix: "/api/v1" },
  storage: { prefix: "demo" },
  pagination: { pageSize: 30 },
  cli: { binaries: ["tool", "quality"] },
  claudePlugin: { marketplace: "demo", category: "tools" },
};
function fixture(features: unknown) {
  return {
    name: "private-root",
    private: true,
    description: "  Sample project  ",
    scripts: { prepare: "private-script" },
    dependencies: { internal: "1.2.3" },
    appMeta: { displayName: "  Demo ", appCode: "demo", features },
  };
}

test("only selected metadata survives and disabled capabilities have no helpers", () => {
  const result = createStandard(fixture(disabled));
  expect(result).toEqual({
    APP_SCHEMA: {
      description: "Sample project",
      displayName: "Demo",
      appCode: "demo",
      features: disabled,
    },
  });
  expect(Object.isFrozen(result.APP_SCHEMA)).toBe(true);
});

test("enabled features provide isolated immutable metadata and scoped helpers", () => {
  const source = structuredClone(enabled);
  const standard = createStandard(fixture(source));
  source.cli.binaries.pop();
  const { features } = standard.APP_SCHEMA;
  expect(features.cli).toEqual(enabled.cli);
  expect(Object.isFrozen(features)).toBe(true);
  expect(Object.isFrozen(features.cli && features.cli.binaries)).toBe(true);
  expect(standard.getStorageKey?.("user")).toBe("demo:user");
  expect(standard.getApiPath?.("users/42")).toBe("/api/v1/users/42");
  expect(() => standard.getApiPath?.("../escape")).toThrow();
  expect(standard.getUserAgent?.({ name: "@demo/tool", version: "1.2.3" })).toBe("demo-tool/1.2.3");
  expect(() => standard.getUserAgent?.({ name: "tool", version: "" })).toThrow();
  const query = standard.PaginationQuerySchema;
  expect(query?.parse({})).toEqual({ page: 1, pageSize: 30 });
  expect(query?.parse({ page: "3", pageSize: "8" })).toEqual({ page: 3, pageSize: 8 });
  for (const page of [0, "0", -1, true, "1e2", 1.2, " ", "9007199254740992"]) {
    expect(query?.safeParse({ page }).success).toBe(false);
  }
});

test("helpers depend only on their own capability", () => {
  const cases = [
    ["api", ["getApiPath", "getUserAgent"]],
    ["storage", ["getStorageKey"]],
    ["pagination", ["PaginationQuerySchema"]],
    ["cli", []],
    ["claudePlugin", []],
  ] as const;
  for (const [key, helpers] of cases) {
    const result = createStandard(fixture({ ...disabled, [key]: enabled[key] }));
    expect(Object.keys(result).sort()).toEqual(["APP_SCHEMA", ...helpers].sort());
  }
});

test("each feature is explicit and conditional metadata is strict", () => {
  for (const key of Object.keys(disabled)) {
    expect(() => createStandard(fixture({ ...disabled, [key]: undefined }))).toThrow();
  }
  for (const key of ["api", "storage", "pagination", "cli", "claudePlugin"]) {
    for (const value of [true, {}, { enabled: false, prefix: "stale" }]) {
      expect(() => createStandard(fixture({ ...disabled, [key]: value }))).toThrow();
    }
  }
  for (const invalid of [
    { api: { prefix: "//outside" } },
    { storage: { prefix: " " } },
    { pagination: { pageSize: 0 } },
    { cli: { binaries: [] } },
    { cli: { binaries: ["dup", "dup"] } },
    { claudePlugin: { marketplace: "demo" } },
    { unknown: true },
  ])
    expect(() => createStandard(fixture({ ...enabled, ...invalid }))).toThrow();
  const root = fixture(disabled);
  for (const patch of [
    { version: "1.0.0" },
    { unknown: true },
    { private: false },
    { appMeta: { ...root.appMeta, apiPrefix: "/api" } },
    { appMeta: { ...root.appMeta, displayName: " " } },
  ]) {
    expect(() => createStandard({ ...root, ...patch })).toThrow();
  }
});

test("the baseline is extensible and every required tool is enforced", () => {
  const base = {
    tools: [...mandatoryTools, "extra"],
    compiledDistribution: false,
    pythonSource: false,
  };
  expect(mandatoryTools).toHaveLength(17);
  expect(ToolchainSchema.parse(base)).toEqual(base);
  for (const name of mandatoryTools) {
    expect(() =>
      ToolchainSchema.parse({ ...base, tools: base.tools.filter((tool) => tool !== name) }),
    ).toThrow(name);
  }
  expect(() => ToolchainSchema.parse({ ...base, compiledDistribution: true })).toThrow("tsdown");
  expect(() => ToolchainSchema.parse({ ...base, pythonSource: true })).toThrow("ruff");
  expect(
    ToolchainSchema.safeParse({
      tools: [...base.tools, "ruff", "tsdown"],
      compiledDistribution: true,
      pythonSource: true,
    }).success,
  ).toBe(true);
});
