#!/usr/bin/env bun
/**
 * Decide whether a release run may allocate a version.
 *
 * The program has exactly one version, and it is allocated by hand on `test`.
 * Every other run publishes a tree that was already accepted. So the decision
 * has one allocating case, and it refuses the combinations that would spend a
 * version by accident instead of continuing without one.
 *
 * The decision lives here, apart from the workflow, so it can be tested
 * without a repository or a workflow run. The workflow reads the answer and
 * applies it.
 */

/** The ref a version is allocated on. */
export const ALLOCATION_REF = "refs/heads/test";

export type TriggerInput = {
  /** The workflow event name: `push` or `workflow_dispatch`. */
  event: string;
  /** The ref the run is on, for example `refs/heads/test`. */
  ref: string;
  /** Whether the operator asked for the allocation. */
  allocate: boolean;
};

export type TriggerDecision = {
  /** Whether this run may allocate the version. */
  allowed: boolean;
  /** Whether the run must fail rather than continue without allocating. */
  refuse: boolean;
  /** Why the decision came out this way. */
  reason: string;
};

export function decideAllocation(input: TriggerInput): TriggerDecision {
  // The flag is honoured on one ref only. Everywhere else it is a mistake the
  // operator needs to see, not a request to be ignored.
  if (input.allocate && input.ref !== ALLOCATION_REF) {
    return {
      allowed: false,
      refuse: true,
      reason: `allocate=true is honoured only on ${ALLOCATION_REF}, not ${input.ref}`,
    };
  }
  // A push publishes an accepted tree. It never allocates, and it is not an
  // error either: it is the ordinary path.
  if (input.event !== "workflow_dispatch") {
    return { allowed: false, refuse: false, reason: "only a dispatch allocates a version" };
  }
  // A dispatch on another ref resumes an interrupted release. It never
  // allocates, and it is not an error either.
  if (input.ref !== ALLOCATION_REF) {
    return { allowed: false, refuse: false, reason: `a dispatch on ${input.ref} never allocates a version` };
  }
  // A dispatch on the allocation ref without the flag is a mistake worth
  // failing on: the operator meant to spend the version and did not say so.
  if (!input.allocate) {
    return {
      allowed: false,
      refuse: true,
      reason: `a dispatch on ${ALLOCATION_REF} allocates a version only with allocate=true`,
    };
  }
  return { allowed: true, refuse: false, reason: "the operator asked for the program's one version" };
}

/** The decision for the environment the workflow runs in. */
export function triggerFromEnv(env: NodeJS.ProcessEnv = process.env): TriggerDecision {
  return decideAllocation({
    event: env.RILL_EVENT_NAME ?? "",
    ref: env.RILL_REF ?? "",
    allocate: env.RILL_ALLOCATE === "true",
  });
}

if (import.meta.main) {
  const decision = triggerFromEnv();
  if (decision.refuse) {
    console.error(`FAIL\trelease-trigger\t-\t${decision.reason}`);
    process.exit(1);
  }
  console.error(`release-trigger\t${decision.reason}`);
  console.log(decision.allowed ? "true" : "false");

}
