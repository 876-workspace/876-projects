# Integration type fixes

Corrective Brief across phases 6, 8, 9 and 16 (PROJ-302). Do not redo any phase and do not overwrite any phase report.

## Objective

The combined branch has the type errors below, found by a typecheck on hostbox. Fix each one in the code or the test, whichever is wrong, without changing the behaviour the phase Briefs describe.

## Errors

```
== web tsc
src/app/(app)/goals/[goalId]/_components/goal-detail-data.tsx(85,54): error TS2353: Object literal may only specify known properties, and 'limit' does not exist in type 'Omit<GoalListParams, "projectId"> & RequestOptions'.
src/features/projects/components/my-work-sections.test.tsx(474,26): error TS2322: Type '{ object: "projects.my-work-issue"; id: string; projectId: string | null; projectKey: string | null; identifier: string; title: string; status: string; statusCategory: "started" | "backlog" | "unstarted"; ... 4 more ...; updatedAt: number; }[]' is not assignable to type '{ object: "projects.my-work-issue"; id: string; projectId: string | null; projectKey: string | null; identifier: string; title: string; status: string; statusCategory: "started" | "backlog" | "unstarted"; ... 5 more ...; execution: { ...; }; }[]'.
== sdk tsc
src/metrics/projects-registry.test.ts(20,37): error TS2345: Argument of type '"platform"' is not assignable to parameter of type 'never'.
src/metrics/projects-registry.test.ts(83,34): error TS2345: Argument of type '"platform"' is not assignable to parameter of type 'never'.
== mcp tsc
== api tsc (changed files)
src/modules/ai-catalog/__tests__/ai-catalog.integrity.integration.test.ts(710,16): error TS2552: Cannot find name 'resolveCatalogLabels'. Did you mean 'resolveCatalogModel'?
src/modules/reports/reports.repository.ts(497,3): error TS2322: Type '{ id: string; createdAt: bigint; introducedInReleaseId: string | null; }[]' is not assignable to type 'DeliveryRegressionBugRow[]'.
src/modules/reports/reports.repository.ts(498,19): error TS2677: A type predicate's type must be assignable to its parameter's type.
src/modules/statistics/platform-statistics.service.ts(41,56): error TS2345: Argument of type '"platform"' is not assignable to parameter of type 'never'.
src/modules/statistics/platform-statistics.service.ts(50,50): error TS2345: Argument of type '"platform"' is not assignable to parameter of type 'never'.
```

Notes:
- The `"platform"` errors come from phase 16, which brought back a `platform` scope. The scope type and `defineMetric` must accept `platform` again where phase 16 intends.
- `ai-catalog.integrity.integration.test.ts` imports `resolveCatalogLabels`, which phase 9 moved or renamed. Point the test at the new name.
- `reports.repository.ts` lines 497–498: fix the row type or the type predicate.

## Rules

- Leave `src/app/api/reports/**` alone. Another worker is building the Reports Center there right now.
- Don't run typecheck, lint or `eight76 heavy`, because the orchestrator reruns the typecheck on hostbox. You may run the test files next to the files you change with `node_modules/.bin/vitest run <path>`.
- Don't commit.
- Write `plans/projects-insights/reports/09a-integration-type-fixes.md` listing each error with its fix.
