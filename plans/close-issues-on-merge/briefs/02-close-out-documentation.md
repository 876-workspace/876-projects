# Document the close-out step after merge

Issue: PROJ-323
Repository: /root/wt/close-on-merge (branch fix/close-issues-on-merge). Do not commit.
Read `plans/close-issues-on-merge/plan.md`, D01 and the Phase 1 report first, then the merged code in
`cli/src/run-finalize.ts` and `apps/api/src/modules/delivery/delivery.run-finalize.ts`.
Write your report to `plans/close-issues-on-merge/reports/02-close-out-documentation.md`.

## Objective

A reader learns what to run after merging a pull request and what it closes.

## Requirements

- One page, "Closing work after a merge", published to project PROJ with the `docs.write` workflow:
  the command, what counts as merge evidence, which Issues close, when a Goal completes, what is removed,
  and what to do when `gh` is unavailable.
- Update the `run finalize` section of `cli/README.md` to match.

## Verification

The page is published and the README section matches `RUN_FINALIZE_USAGE`.

## Deliverables

The published page reference and the README change, listed in the report.
