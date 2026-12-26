# Usage and cost guide

## Objective

A person understands each usage figure, knows which tools report usage, and does not take an API-price value for a bill.

## Scope

Two pages in the documentation of the Projects project in 876 Projects, written by the orchestrator after the release. Read the merged code and the reports of Phases 1 to 11 first.

## Requirements

**Guide: "Understand AI usage and cost"**

- What input, cached input, cache writes, output and reasoning are, with one worked example whose parts add up.
- API-price value, paid, and subscription share, with the example of a 100 USD plan from D05.
- What complete, incomplete and unavailable mean, and what to do about each reason.
- Why figures from before the release changed.
- Where the figures appear, and who sees which.

**Reference: "Usage capture"**

- The table of tools from the report of Phase 5, updated with Phase 7.
- What is sent from a machine, and what never is.
- `usage.tracking`, `usage.budget`, and telemetry for launched Claude sessions, with how to switch it off.
- `eight76 usage rescan`, with its options and an example.
- `usage.summary` for agents, with two example calls.
- Known limits: extra usage credits are not recognised, interactive Antigravity sessions are unavailable, and old session files are deleted by the tools.

Update existing pages that describe usage or budgets instead of repeating them.

## Constraints

Publish with the `docs.write` workflow. Do not add a documentation folder to the repository.

## Verification

- Run each command and call in the pages once against the released version.
- `docs.check` for the changed paths.

## Deliverables

Two published pages, and `plans/ai-usage-accounting/reports/12-usage-and-cost-guide.md`.
