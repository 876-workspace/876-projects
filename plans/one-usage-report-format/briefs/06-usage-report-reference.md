# Usage report reference

## Objective

A person or an agent can read a usage report, understand a failure, and add a provider without reading the code.

## Scope

One reference page in the documentation of the Projects project in 876 Projects, written by the orchestrator after the release.

## Requirements

- Every field with its meaning, from the comments in `sdk/src/ai-report/contract.ts`.
- One real example per provider, without account references.
- The states that are kept apart, from D03.
- The reasons for a failed read, with the next step.
- "Add a provider": the reader, its recorded answer, the plan entry, and what must not be done.
- `eight76 usage` with its options.

## Constraints

Publish with the `docs.write` workflow. Update pages that describe the old rows.

## Verification

Run each command on the page once. Run `docs.check` for the changed paths.

## Deliverables

The page, and `plans/one-usage-report-format/reports/06-usage-report-reference.md`.
