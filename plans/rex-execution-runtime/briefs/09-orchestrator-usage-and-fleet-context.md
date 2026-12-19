# Usage and fleet context for orchestrators

Issue: PROJ-1002
Repository: 876-projects, branch `feat/orchestrator-usage-context` from `main`. Do not commit.
Decisions: D12. Read the Goal Fleet context for orchestrators and its Issues first and reuse what exists; read `eight76 usage` and the quota collectors under `cli/src/daemon/` (`usage-snapshot.ts` and the readers).

## Objective

An orchestrator never has to ask which worker to use: every recipe, `eight76 wait` result and session start carries current usage and machine context, and failing readers are visible.

## Target shape

1. A `fleetContext` block (reuse the Goal's shape if it exists) with, per account: harness, window, used percent, state, reading age, collector health; per machine: available memory, running workers, runtime health.
2. Returned by `projects_context` at session start, `delegate.start` and `eight76 recipe`, `eight76 wait` and session end results.
3. A stale or failing reader shows as `unknown` with its error, never as "available". On 2026-12-19 six of eight collectors were `reader-failed` and agy3 showed 1% used while it was out.
4. Accounts learn from real failures: a quota classification from the forwarder (Phase 4) or the current launcher marks the account exhausted until its window resets, overriding the reader.
5. `eight76 usage` prints the same data, with the age of each reading.

## Tests

Context present in each result; stale reader shown as unknown; failure-learned state overrides a stale reader.

## Report

Files, tests with output, an example context block.
