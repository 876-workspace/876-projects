# Integration type fixes

Issue: PROJ-302 · Plan: Projects statistics and insights, corrective Brief across phases 6, 8, 9 and 16

## Summary

Each type error listed in the Brief has a fix. The tests next to the changed files pass, apart from the database tests, which were skipped. Typecheck was not run, so the errors are not yet confirmed gone.

## Errors and fixes

| Error | Cause | Fix |
| --- | --- | --- |
| `goal-detail-data.tsx(85)`: `limit` does not exist | The goals list takes no `limit`. The SDK dropped it from the query string, and the API returns every Goal of the Project. | Removed `{ limit: 100 }`. The request sent is the same. |
| `my-work-sections.test.tsx(474)`: items lack `execution` | The test put plain Issues in `agentWork`. | The test uses `agentIssue('running')` there. The asserted count still comes from `totalCount`. |
| `projects-registry.test.ts(20, 83)`: `"platform"` not assignable to `never` | `includes` on the union of the registry's literal `scopes` arrays has no common element type. `StatisticScope` and `defineMetric` already accept `platform`. | `definitions` is typed as `MetricDefinition[]`; a now redundant cast is removed. |
| `platform-statistics.service.ts(41)`: same | Same | `listPlatformDefinitions` uses the registry's `forScope('platform')`. |
| `platform-statistics.service.ts(50)`: same | Same | `definition` is typed as `MetricDefinition \| undefined`. |
| `ai-catalog.integrity.integration.test.ts(710)`: cannot find `resolveCatalogLabels` | The function still has that name, in `ai-catalog.service.ts`. The test did not import it. | Added it to the existing import. |
| `reports.repository.ts(497, 498)`: row type and type predicate | The predicate claimed `DeliveryRegressionBugRow`, whose `createdAt` is wider than the selected `bigint`. | The predicate narrows only `introducedInReleaseId` to `string`. |

`src/app/api/reports/**` was not touched.

## Verification

| Check | Result |
| --- | --- |
| `vitest run src/metrics --maxWorkers=1` in `sdk/` | Observed: 6 files, 191 tests passed |
| `vitest run -c <temporary config> src/features/projects/components/my-work-sections.test.tsx "src/app/(app)/goals/[goalId]"` | Observed: 2 files, 36 tests passed |
| `vitest run -c <temporary config> src/modules/statistics/platform-statistics src/modules/reports/__tests__ src/modules/ai-catalog/__tests__/ai-catalog.integrity` in `apps/api/` | Observed: 11 files passed, 2 skipped; 123 tests passed, 23 skipped |
| The two commands above with the repository config | Observed: the web files and the platform statistics files fail to load, `"./metrics" is not exported` from `@876/projects` |
| `prettier --check` on the six changed code files | Observed: passed |
| Database integration tests, including the AI catalog integrity test | Not run: skipped without a test database |
| Typecheck, lint | Not run: the Brief gives the typecheck to the orchestrator |

The temporary config was needed because this worktree's `node_modules` link to `/root/projects/876-projects`, so `@876/projects` resolves to that checkout's SDK. The config pointed `@876/projects/*` at this tree's `sdk/src` and was removed afterwards.

## 876 records

The 876 Projects MCP tools were not available in this session, so `projects_context`, `execution.report` and `projects_session end` were not called, and this worker is not recorded on the Brief by this session. The assignment was read from the Brief file.

## What is left

- Rerun the web, SDK and API typecheck on hostbox.
- Run the AI catalog integrity test against a test database.
