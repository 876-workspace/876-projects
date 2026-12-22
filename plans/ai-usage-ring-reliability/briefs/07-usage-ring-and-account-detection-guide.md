# Usage ring and account detection guide

Issue: PROJ-1180 · Report: `plans/ai-usage-ring-reliability/reports/07-usage-ring-and-account-detection-guide.md`

## Objective

People can look up what the ring shows, how accounts and plans are detected, and what to do when one is missing. This phase runs in 876 Projects after the code is merged and deployed. Claude Duet does not do it.

## Scope

One page in the PROJ documentation, published with the `docs.write` workflow. Update an existing usage page instead of adding a second one if there is one.

## Requirements

Read the merged code first. Cover, in this order:

1. What the ring shows, and what dashed and muted mean.
2. The usage sheet: most used, groups, reasons, count.
3. How an account is recognised across machines, and why the same sign-in appears once.
4. How the plan is detected, and how to choose one by hand.
5. Tools without usage limits.
6. An account is missing or signed out: the commands to check it, with real output.
7. How a daemon picks up a new build, and `eight76 daemon restart`.

## Constraints

- Describe only what the merged code does.
- No account ids, email addresses or full references.

## Out of scope

A docs folder in the repository.

## Verification

- Every command on the page was run and its output matches.
- `docs.check` passes.

## Deliverables

- The published page, linked to the Goal
- The report
