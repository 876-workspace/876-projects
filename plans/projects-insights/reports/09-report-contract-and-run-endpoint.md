# Report contract and one run and export endpoint

Issue: PROJ-320 · Plan: Projects statistics and insights, Phase 9 · Brief: `impbrf_01a24253e79f746b9614465f3b851090`

Status: **partial**. One requirement is blocked: `src/features/reports/dashboard-metrics.ts` is not deleted. Typecheck and lint were not run, as the Brief's continuation says.

## Reported defects

Line numbers are for `apps/api/src/modules/reports/` at HEAD (`e71b86408`), before this phase.

| Defect | Verdict | Evidence at HEAD | Fix |
| --- | --- | --- | --- |
| Work report takes a date range but does not apply it | Confirmed | `reports.service.ts:331` validates the period, `:350-356` calls `listReportIssues` with only `projectId`, and `reports.repository.ts:199-243` has no date filter | `issue-summary` selects Issues created in the period. Test: "applies the work period to the Issue summary query" |
| Health progress counts canceled as done | Confirmed | `reports.service.ts:424` computes `closed = all - open`; `reports.serializers.ts:196` treats `done` and `canceled` as not open | Completed out of not-canceled Issues. Test: "reports completed out of not-canceled Issues as health progress" |
| Workload returns 0 planned minutes | Confirmed | `reports.service.ts:726-728` hard-codes `plannedMinutes: 0` | `null` with a `reports/unavailable` warning. Test: "reports planned minutes as unavailable, never zero" |
| Budget variance fetches billing per Project | Confirmed | `reports.service.ts:606-610` calls `retrieveReportBilling` once per Project | One `listReportBillings` read. Test: "totals budget variance per currency with one billing read" |

## Summary

An earlier worker wrote most of this phase before running out of quota. This pass reviewed it, ran the tests, removed three leftover mocks of deleted repository functions from `member-capacity.test.ts`, and wrote this report. No product code changed in this pass.

## Changes

- `@876/projects/reports`: definition, query, result, registry, CSV, URL and view helpers, with 23 report definitions.
- API: `GET reports/definitions`, `POST reports/run` and `GET reports/export`, with one executor per key. The per-report routes, controller functions and SDK methods are gone.
- Shared queries moved to `apps/api/src/modules/statistics/datasets/` for executors and metric runners.
- SDK `projects.reports`: `run`, `runAll`, `definitions`, `export`.
- Report page loaders, the Next.js CSV handlers and the MCP report reads use the new calls. The work report takes overdue and the previous period total from `projects.metrics.query`.

## Changed files

- `sdk/src/reports/**`, `sdk/src/resources/reports.ts` and its test, `sdk/src/{index,contracts,types}.ts`, `sdk/package.json`, `sdk/public-exports.json`
- `apps/api/src/modules/reports/**`
- `apps/api/src/modules/statistics/datasets/**` and the metric runners and repository that import them (the statistics folder also holds other phases' uncommitted work)
- `apps/api/src/http/__tests__/project-access-matrix.integration.test.ts`
- `src/features/reports/**`, `src/app/api/reports/**`, `src/types/reporting.ts`, `src/test/report-results.ts`
- `mcp/src/{format,handlers,handlers.releases,schemas,tool-definitions,tool-policy}.ts`, `mcp/src/gateway/{describe,read,summaries}.ts` and related tests

The working tree also holds other phases' uncommitted changes, so review by path.

## Verification

All test runs used `--maxWorkers=1` and invalid database URLs. `node_modules` resolves `@876/projects` and `@876/agent-runtime` to the main checkout, so the runs used a temporary alias to this worktree's sources. The alias file and the temporary web config were removed afterwards.

| Check | Result |
| --- | --- |
| `sdk`: vitest `src/reports src/resources/reports.test.ts src/resources/metrics.test.ts src/metrics` | Observed: 9 files, 237 tests passed |
| `apps/api`: vitest `src/modules/reports src/modules/statistics` | Observed: 16 files passed, 1 skipped; 216 tests passed, 7 skipped |
| `apps/api`: vitest `src/modules/reports` after the mock cleanup | Observed: 9 files passed, 1 skipped; 111 tests passed, 7 skipped |
| web: vitest `src/features/reports src/app/api/reports` | Observed: 35 files, 188 tests passed |
| `apps/api`: vitest `src/http/__tests__` | Observed: **3 failed** in `session-auth.test.ts`; 7 other files passed, 1 skipped |
| `mcp`: vitest `src/handlers src/operations src/gateway src/metric-tools` | Observed: **3 failed**, 360 passed |
| `prettier --check` on the report, statistics and web report paths | Observed: passed |
| `pnpm --filter @876/projects typecheck` | Not run |
| `pnpm --filter @876/projects-api typecheck` | Not run |
| web `tsc --noEmit` | Not run |
| lint | Not run |
| Database integration tests | Not run |

### Failures outside the report tests

None was checked against a clean HEAD, so "not from this phase" is a reading of the code.

- `session-auth.test.ts` (my-work twice, notifications once): each returns 500 because `attachOrganizationProjectScope` reaches an unmocked tenant query. The test, the calendar and automation routes and the access middleware are unchanged from HEAD.
- `mcp/src/operations/registry.test.ts`, "picks the first required string ref parameter": the expected list lacks `metric.get`, which the uncommitted metric tools add to the catalog. This looks like Phase 12 work.
- `registry.test.ts`, "enforces the canonical Customers policy": the call fails input validation before the policy check.
- `mcp/src/gateway/session.test.ts`, PROJ-218 child ending: one assertion fails in session code this phase does not change.

## Deviations

- **`dashboard-metrics.ts` is kept.** `src/features/fleet/fleet-page.tsx` and `usage-page.tsx` import it, the Brief forbids editing `src/features/fleet/**`, and a re-export is not allowed. The report components still use it to shape report rows for their charts. Deleting it needs the fleet owner, or permission to edit those two imports, and a new home for the chart helpers.
- **Only the work report KPI strip calls metrics.** The other strips still derive numbers from report rows. This pass did not prove that any metric covers the same population as those numbers; project health "open" and "overdue" are the candidates to check.

## Known limitations

- A report run calculates every matching row and then pages in memory, so `runAll` repeats the calculation for each page of 500.
- The workload person label is the user ID.
- Phase 13 was editing this tree during this pass (`apps/api/src/modules/suggestions/`, `routes.ts`, new SDK suggestion files), although this Brief says the phase runs alone. The test results reflect the tree at the time of each run.
- The untracked `zz-wt.vitest.config.ts` files in `sdk/`, `apps/api/` and `mcp/` import a `zz-wt-alias.mjs` that does not exist. They were left in place and should not be committed.
- The 876-projects tools were not available in this session, so `projects_context`, `execution.report` and `projects_session end` were not called. The Brief was read from its file.
