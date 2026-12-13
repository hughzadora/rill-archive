# Review and correction limits

A review finds a defect; it does not open an unbounded loop. These limits apply
across changed SHAs, sessions, and agents for one delivery, and they are the
same budget the phase contract names.

## What blocks delivery

Only these block, and each carries its requirement, evidence, and impact:

- A material, unapproved deviation from the approved architecture or a settled
  contract.
- A behaviour regression, or a required acceptance that failed.
- A security or privacy defect.
- A release, rollback, or recovery defect.
- A required quality gate that failed or was bypassed.

Everything else — naming, prose, style, minor polish, a preference — is
advisory. An advisory finding is recorded and does not reopen the work. When no
blocker remains, the review ends; do not keep reviewing to find more.

## The budget

- **Three corrective attempts for one problem.** Count attempts across SHAs,
  sessions, and agents. If two attempts fail on the same premise, test the
  premise directly before a third: the premise, not the fix, is the suspect.
- **Three blocking remediation/review rounds per delivery**, after the initial
  implementation and review. A round is one remediation followed by its
  re-review.
- **Re-review only what changed.** A fix re-invalidates the checks and review
  of the affected scope, not the whole delivery. Reuse a passing result for the
  same candidate and scope.

## On exhaustion

When the budget is spent, preserve a safe state — no half-applied migration, no
weakened check, no unverified publish — and report the exact blocker with its
evidence and impact. Do not take a fourth attempt without explicit Owner
authorization, and do not bypass the blocker to finish.
