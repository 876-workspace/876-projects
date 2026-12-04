# Report: Fleet and execution insights

Issue: PROJ-314 · Phase 15

## Summary

Nine fleet and execution metrics are registered with runners. Five catalog insights read them, and Home's Active agents tile now carries a fleet line ("3 running · 2 queued · 1 failed today"). Typecheck, lint and `eight76 heavy` were not run, as the Brief says; the orchestrator runs them.

## Changes

- Registry: `sdk/src/metrics/registry/fleet.ts` (category `fleet`) adds `workers-confirmed-running`, `executions-queued`, `execution-queue-wait`, `execution-outcomes`, `execution-success-rate`, `executions-per-issue`, `executions-missing-report`, `worker-slots-free`, `quota-remaining`.
- Snapshot runners (`fleet-metric-runners.ts`) read the fleet board (`executionBoard`, the same reconciliation the board uses), and for quota the accounts and limit snapshots through `buildFleetAccounts`. No delivery or execution-request file changed.
  - Confirmed running counts only requests in the `running` state; the board already downgrades unconfirmed ones to `recovering`.
  - Queue counts `requested`, `queued` and `blocked`, by hold reason (`none` when no reason).
  - Slots free sum online machines with a known size.
  - Quota gives one row per account window with the reading's age; the value is the lowest remaining and nothing is summed or averaged.
- Flow runners (`execution-flow.repository.ts`) are SQL over executions, runs and reports.
  - Success rate is completed over completed, failed, killed, interrupted and quota-exhausted, from totals per bucket.
  - Canceled is only a row in the outcomes breakdown.
  - Missing report: a finished Execution with at least one synthetic report (kind `recovery`, or source `daemon:recovery:` or `server:recovery:`) and no other report.
- `executionScope` is now exported from `statistics.repository.ts` for reuse.
- Insights: catalog entries `confirmed-workers`, `queued-requests`, `agent-success-rate`, `free-worker-slots`, `quota-remaining` (spec, renderers, catalog behaviour).
- Home: `HomeHeadlineMetrics.organizationWeek` became `organizationToday` (failed today); the Active agents context joins running, queued and failed today, leaving out any part that is unavailable.

## Changed files

- sdk/src/metrics/registry/fleet.ts (new), registry/index.ts, projects-registry.test.ts
- sdk/src/dashboards.ts
- apps/api/src/modules/statistics/execution-flow.repository.ts (new) and test
- apps/api/src/modules/statistics/fleet-metric-runners.ts (new) and test
- apps/api/src/modules/statistics/execution-metric-runners.ts, statistics.repository.ts, metric-runners.test.ts
- src/features/insights/catalog.ts, renderers.tsx, insights.test.ts
- src/features/home/home-dashboard.tsx, home-dashboard.test.tsx
- src/app/(app)/_components/home-data.tsx

## Verification

| Check | Result |
| --- | --- |
| sdk `vitest run src/dashboards.test.ts src/metrics` | 7 files, 207 tests passed |
| api statistics tests (metric-runners, execution-flow.repository, fleet-metric-runners and the other statistics suites) | 118 tests passed; `platform-statistics.service.test.ts` and `platform-statistics.routes.test.ts` fail to load for a resolution reason (below) |
| web `src/features/home`, `src/features/insights` | 2 files, 14 tests passed |
| typecheck (sdk, api, web) | not run, per the Brief |

The worktree's `node_modules` link the main checkout's older SDK, so API and web tests cannot resolve `@876/projects/metrics` or `/reports` as is. I ran them with throwaway vitest configs outside the repo that alias SDK subpaths to the worktree source. The two platform-statistics suites still fail on `@876/projects/reports`, which my alias list did not cover; they are unrelated to this change. `/tmp` was full (tmpfs 100%), so I ran with `TMPDIR` under `/root/.cache/insights-tmp`; that directory can be deleted.

## Deviations

- `executions-per-issue` is reported in hundredths (150 is 1.5 attempts), because metric values are integers (`BigInt` on the client). Its unit is `count`, so the tile shows the hundredths number; a decimal display needs a unit change in a later phase.
- `quota-remaining` and `execution-success-rate` use basis points, like `project-completion`.
- Home's second failed read moved from the last 7 days to today to match the requested line.

## Known limitations

- Fleet metrics read the board with an unrestricted viewer. A project or user scope filters by the Run behind each request, and the caller's readable projects apply; machine slots and quota are organization-wide and not filtered by project.
- Workers not posted as execution requests (an orchestrator's unlisted children) are not in `workers-confirmed-running`.
- Per-model quota windows appear as separate rows; stale readings are shown with their age, not hidden.
