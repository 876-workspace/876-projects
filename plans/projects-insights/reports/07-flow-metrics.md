# Flow metrics report

## Summary

Seven flow metrics are registered and calculated in SQL: cycle time, lead time, issues reopened, reopen rate, scope added, scope removed and time in status. No check was run; the coordinator runs them in one batch.

## Changes

- Registry: seven definitions in `sdk/src/metrics/registry/issues.ts`, listed in `registry/index.ts` and the registry key test.
- `apps/api/src/modules/statistics/flow-metrics.repository.ts`: the SQL (`percentile_cont`, `width_bucket`, `LAG`), the history check (`earliestEventAt`, `assertHistory`, code `metrics/no-history`, message "History starts on <date>"), and `calculateFlow`.
- `issue-metric-runners.ts` registers the seven runners.
- `statistics.repository.ts` exports the shared helpers; `CalcResult.series` now allows `null` per bucket.
- `statistics.service.ts` omits null series buckets (not zero). A comparison window that is unavailable gives `previous: null` instead of failing the metric.
- Tests: `flow-metrics.repository.test.ts` (mocked `$queryRaw` fixtures).

## Changed files

- `sdk/src/metrics/registry/issues.ts`, `sdk/src/metrics/registry/index.ts`, `sdk/src/metrics/projects-registry.test.ts`
- `apps/api/src/modules/statistics/flow-metrics.repository.ts` and `.test.ts` (new)
- `apps/api/src/modules/statistics/{issue-metric-runners,statistics.repository,statistics.service,statistics.types}.ts`

## Verification

| Check | Result |
| --- | --- |
| `pnpm --filter @876/projects typecheck` | not run (host busy, coordinator batch) |
| `pnpm --filter @876/projects-api typecheck` | not run |
| statistics and metrics vitest files | not run |

## Deviations

- `time-in-status` is registered as a flow metric with dateField `completed-at` and no granularities. The platform rejects windows and dateFields on snapshots, and the metric needs the window.
- Tests use mocked query results and SQL text assertions, since database configs are forbidden. They do not run the SQL.
- A tenant with no events at all is `no-history` ("No history has been recorded yet.").

## Known limitations

- Scope metrics use an Issue's current project or goal for "created in" and "canceled in" scope; an Issue moved away later is not counted as created there.
- Cycle and lead time, and the empty-period case, return `metrics/nothing-to-measure` when nothing finished in the window.
- The new SQL has never run against a real database.
