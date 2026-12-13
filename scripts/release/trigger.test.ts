import { describe, expect, test } from "bun:test";
import { ALLOCATION_REF, decideAllocation, triggerFromEnv } from "./trigger";

describe("release allocation trigger", () => {
  test("a dispatch on test with the flag allocates the version", () => {
    const decision = decideAllocation({
      event: "workflow_dispatch",
      ref: ALLOCATION_REF,
      allocate: true,
    });
    expect(decision.allowed).toBe(true);
    expect(decision.refuse).toBe(false);
  });

  test("a dispatch on test without the flag refuses rather than declining", () => {
    const decision = decideAllocation({
      event: "workflow_dispatch",
      ref: ALLOCATION_REF,
      allocate: false,
    });
    expect(decision.allowed).toBe(false);
    expect(decision.refuse).toBe(true);
  });

  test("the flag on any other ref refuses", () => {
    const decision = decideAllocation({
      event: "workflow_dispatch",
      ref: "refs/heads/main",
      allocate: true,
    });
    expect(decision.allowed).toBe(false);
    expect(decision.refuse).toBe(true);
  });

  test("a dispatch on main without the flag neither allocates nor refuses", () => {
    const decision = decideAllocation({
      event: "workflow_dispatch",
      ref: "refs/heads/main",
      allocate: false,
    });
    expect(decision.allowed).toBe(false);
    expect(decision.refuse).toBe(false);
  });

  test("a push never allocates", () => {
    for (const ref of ["refs/heads/main", ALLOCATION_REF]) {
      const decision = decideAllocation({ event: "push", ref, allocate: false });
      expect(decision.allowed).toBe(false);
      expect(decision.refuse).toBe(false);
    }
  });

  test("the environment carries the event, the ref and the flag", () => {
    expect(
      triggerFromEnv({
        RILL_EVENT_NAME: "workflow_dispatch",
        RILL_REF: ALLOCATION_REF,
        RILL_ALLOCATE: "true",
      }).allowed,
    ).toBe(true);
    expect(
      triggerFromEnv({
        RILL_EVENT_NAME: "push",
        RILL_REF: ALLOCATION_REF,
        RILL_ALLOCATE: "true",
      }).allowed,
    ).toBe(false);
  });
});
