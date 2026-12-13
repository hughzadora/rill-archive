import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dir, "../..");

type WorkflowStep = { id?: string; name?: string; if?: string; run?: string };
type Workflow = {
  on: {
    push?: { branches?: string[] };
    workflow_dispatch?: { inputs?: Record<string, { default?: unknown }> };
    pull_request?: unknown;
  };
  jobs: { release: { steps: WorkflowStep[] } };
};

/**
 * The release workflow as GitHub Actions reads it.
 *
 * `Bun.YAML` follows YAML 1.2 and keeps `on` a string key. A YAML 1.1 parser
 * would turn it into the boolean `true` and every lookup below would throw
 * instead of failing an assertion.
 */
function releaseWorkflow(): Workflow {
  return Bun.YAML.parse(readFileSync(join(ROOT, ".github/workflows/release.yml"), "utf8")) as Workflow;
}

describe("release workflow triggers", () => {
  test("a push to test starts no release run", () => {
    expect(releaseWorkflow().on.push?.branches).toEqual(["main"]);
  });

  test("a push to main still publishes the accepted tree", () => {
    expect(releaseWorkflow().on.push?.branches).toContain("main");
  });

  test("the version is allocated only by a deliberate dispatch", () => {
    expect(releaseWorkflow().on.workflow_dispatch?.inputs?.allocate?.default).toBe(false);
  });

  test("pull request code never reaches the release workflow", () => {
    expect(releaseWorkflow().on.pull_request).toBeUndefined();
  });
});

describe("release workflow allocation gate", () => {
  test("the gate decides before the release is planned", () => {
    const steps = releaseWorkflow().jobs.release.steps;
    const gate = steps.findIndex((step) => step.id === "allocate");
    const plan = steps.findIndex((step) => step.id === "plan");
    expect(gate).toBeGreaterThan(-1);
    expect(gate).toBeLessThan(plan);
  });

  test("the gate reads the decision from the tested module", () => {
    const gate = releaseWorkflow().jobs.release.steps.find((step) => step.id === "allocate");
    expect(gate?.run).toContain("$(bun scripts/release/trigger.ts)");
  });

  test("the apply step allocates only behind the gate", () => {
    const apply = releaseWorkflow().jobs.release.steps.find((step) =>
      step.name?.startsWith("Apply the plan"),
    );
    expect(apply?.if).toContain(
      "steps.plan.outputs.action == 'bump-and-open-pr' && steps.allocate.outputs.allowed == 'true'",
    );
  });
});
