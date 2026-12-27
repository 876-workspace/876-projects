# Hourly jobs in the Worker tests

Issue: PROJ-1485. Branch: `fix/run-closing`. Report: `reports/01b-hourly-jobs-in-the-worker-tests.md`

## Objective

The Worker tests know the third hourly job, which closes finished Runs.

## Scope

- `apps/api/src/worker.test.ts`

## Current code

- The changes of Briefs 01 and 01a are in this checkout, reviewed and not committed. Keep them.
- The hourly trigger now starts three jobs: the catalog sync, the expired handoffs and `closeFinishedRuns`.
- Two tests expect two outcomes and get three: "closes expired handoffs, also when the catalog sync fails" (line 165) and "syncs the catalog when closing handoffs fails" (line 180).

## Requirements

1. Both tests expect the third outcome, `fulfilled`.
2. Add one test: when the sweep of Runs fails, the other two jobs still finish.
3. Change no other file.

## Tests to write

The one of requirement 2.

## Verification

`pnpm --filter @876/projects-api exec vitest run src/worker.test.ts --maxWorkers=1`. Do not commit.
