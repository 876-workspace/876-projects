# Report AI work by developer, family tree, model, effort and API-equivalent cost

Issue: PROJ-365 · Brief: `12-ai-reports` (`impbrf_01a24c0629a8728a90148d44194ccedb`) · Execution: `agex_01a24c2140cf750cba3d1d89b8a15089`

## Summary

Implemented AI reporting by developer, model family tree, model, effort (effective with requested fallback per D17), and API-equivalent cost (per D11) across the API, SDK, and web UI, plus organization and platform aggregate AI metrics (per D14):

- Removed duplicate `developer` and `provider` usage dimensions, added `model-family-root` (recursive CTE over `projects_ai_model_families`) and `model-effort`, added requested-effort fallback via `projects_execution_launch_provenance.requested_effort` with a `requested` flag, and joined catalog tables directly in SQL for human-readable labels (`Unknown` for null buckets, key fallback for uncataloged values).
- Joined `projects_execution_usage` in `buildAiUsageQuery` for `inputTokens`, `cachedInputTokens`, `outputTokens`, `reasoningTokens`, exact SQL decimal-string `cost` (`sum(COALESCE(reported_cost, calculated_cost))::text`), `unpricedExecutions`, and `costBasis` (`reported`, `api-equivalent`, `mixed`, `unknown`).
- Added tree filters (`developer`, recursive-descendant `family`, `model`, `effort`) to `AiReportFilter`, SQL builders, report registry definitions, executors, and SDK schemas.
- Updated `/reports/ai-delivery` with headline KPIs (Executions, Models used, API-equivalent cost with unpriced note, Cache hit rate from Phase 7's usage summary), a 7-option breakdown selector, breadcrumb drill-down (`All developers › Anthropic › Claude › Claude Sonnet › Model`), `ModelName` rendering, `(requested)` effort labels, cost basis and unpriced notes, preserved retry/orchestrator sections, and responsive 390 px stacked rows.
- Added `AiUsageSummary` (`src/features/delivery/components/ai-usage-summary.tsx`) showing total executions, tokens, cost with basis and unpriced note, cache hit rate, top models with effort and token share, and muted `"Includes delegated work"` text (hidden when empty), wired into the Issue detail side panel and Goal overview.
- Registered organization/project AI metrics (`ai-executions`, `ai-api-equivalent-cost` with `unit: 'money'` and `currencyMode: 'grouped'`) in `sdk/src/metrics/registry/ai.ts` and aggregate-only platform metrics (`ai-executions-platform`, `ai-organizations-by-model` top 50, `ai-api-equivalent-cost-platform`) in `sdk/src/metrics/registry/platform.ts`, backed by aggregate SQL runners that never select tenant/organization IDs and resolve breakdown labels through the catalog.

## Step-by-step progress and checks

- **Step 1 (Dimensions and labels):** Removed `developer`/`provider` duplicates, added `model-family-root` and `model-effort`, added `lp.requested_effort` fallback + `requested` boolean flag, and joined catalog names in SQL. Check: `cd apps/api && npx vitest run src/modules/reports --maxWorkers=1` — passed (9 test files, 118 tests; 1 DB integration file skipped).
- **Step 2 (Tokens and cost on every row):** Joined `projects_execution_usage` for token sums, decimal-string `cost`, `unpricedExecutions`, and `costBasis`; updated SDK schemas, report columns, and row mappers. Check: `cd apps/api && npx vitest run src/modules/reports --maxWorkers=1` — passed (9 test files, 119 tests; 1 skipped).
- **Step 3 (Tree filters):** Added `developer`, recursive-descendant `family`, `model`, and `effort` filters to `AiReportFilter`, `buildAiUsageQuery`, report registry definitions (`developer-usage`, `family-root-usage`, `family-usage`, `effort-usage`, `model-effort-usage`), and executors. Check: `apps/api/src/modules/reports` passed (9 test files, 127 tests; 1 skipped) and `sdk/src/reports/reports.test.ts` passed (1 test file, 40 tests).
- **Step 4 (AI delivery report page):** Added `AiDeliveryHeadlineData`, `AiDeliveryBreakdownData`, `ai-delivery-drilldown.ts`, updated `UsageTable` to the 8 target columns with 390 px stacked rows, `ModelName`, `(requested)` markers, cost basis/unpriced labels, and updated `/reports/ai-delivery` + CSV export routes. Check: `npx vitest run src/features/reports src/app/(app)/reports/ai-delivery/page.test.tsx src/app/api/reports/ai-delivery --maxWorkers=1` — passed (22 test files, 128 tests after fixing multi-match query in test).
- **Step 5 (Issue and Goal AI usage):** Created `src/features/delivery/components/ai-usage-summary.tsx` and mounted it on the Issue detail side panel (`issue-detail-data.tsx`) and Goal overview (`goal-detail-data.tsx`, `goal-detail.tsx`). Check: `npx vitest run src/features/delivery/components/ai-usage-summary.test.tsx src/app/(app)/issues/[issueRef]/_components/issue-detail-data.test.tsx src/app/(app)/goals/[goalId]/_components/goal-detail.test.tsx --maxWorkers=1` — passed (3 test files, 21 tests).
- **Step 6 (Metrics, D14):** Added `sdk/src/metrics/registry/ai.ts`, updated `platform.ts`, `definition.ts`, `query.ts`, `statistics.types.ts`, `statistics.service.ts`, added `ai-metric-runners.ts`, and updated `execution-metric-runners.ts`, `platform-statistics.repository.ts`, and `platform-statistics.service.ts`. Check: `apps/api/src/modules/statistics` passed (10 test files, 140 tests) and `sdk/src/metrics` passed (6 test files, 205 tests).

## Changed files

### API
- `apps/api/src/modules/reports/reports.ai-repository.ts`
- `apps/api/src/modules/reports/executors/execution-filter.ts`
- `apps/api/src/modules/reports/executors/index.ts`
- `apps/api/src/modules/reports/executors/provider-usage.ts`
- `apps/api/src/modules/reports/executors/usage-rows.ts`
- `apps/api/src/modules/reports/__tests__/report-executors.test.ts`
- `apps/api/src/modules/reports/__tests__/reports-ai-dimensions.test.ts`
- `apps/api/src/modules/reports/__tests__/reports-ai-repository.test.ts`
- `apps/api/src/modules/reports/__tests__/reports-ai.integration.test.ts`
- `apps/api/src/modules/statistics/ai-metric-runners.ts` (new)
- `apps/api/src/modules/statistics/ai-metric-runners.test.ts` (new)
- `apps/api/src/modules/statistics/execution-metric-runners.ts`
- `apps/api/src/modules/statistics/metric-runners.test.ts`
- `apps/api/src/modules/statistics/platform-statistics.repository.ts`
- `apps/api/src/modules/statistics/platform-statistics.routes.test.ts`
- `apps/api/src/modules/statistics/platform-statistics.service.ts`
- `apps/api/src/modules/statistics/platform-statistics.service.test.ts`
- `apps/api/src/modules/statistics/statistics.service.ts`
- `apps/api/src/modules/statistics/statistics.service.test.ts`
- `apps/api/src/modules/statistics/statistics.types.ts`

### SDK
- `sdk/src/delivery-provenance-types.ts`
- `sdk/src/types.ts`
- `sdk/src/reports/registry/executions.ts`
- `sdk/src/reports/registry/index.ts`
- `sdk/src/reports/reports.test.ts`
- `sdk/src/metrics/definition.ts`
- `sdk/src/metrics/definition.test.ts`
- `sdk/src/metrics/query.ts`
- `sdk/src/metrics/projects-registry.test.ts`
- `sdk/src/metrics/registry/ai.ts` (new)
- `sdk/src/metrics/registry/platform.ts`
- `sdk/src/metrics/registry/index.ts`

### Web
- `src/types/reporting.ts`
- `src/features/reports/report-query.ts`
- `src/features/reports/ai-report-queries.ts`
- `src/features/reports/ai-report-rows.ts`
- `src/features/reports/ai-delivery-drilldown.ts` (new)
- `src/features/reports/ai-delivery-drilldown.test.ts` (new)
- `src/features/reports/components/ai-delivery-data.tsx`
- `src/features/reports/components/ai-delivery-data.test.tsx`
- `src/app/(app)/reports/ai-delivery/page.tsx`
- `src/app/(app)/reports/ai-delivery/page.test.tsx`
- `src/app/api/reports/ai-delivery/[...report]/route.test.ts`
- `src/features/delivery/components/ai-usage-summary.tsx` (new)
- `src/features/delivery/components/ai-usage-summary.test.tsx` (new)
- `src/app/(app)/issues/[issueRef]/_components/issue-detail-data.tsx`
- `src/app/(app)/goals/[goalId]/_components/goal-detail-data.tsx`
- `src/app/(app)/goals/[goalId]/_components/goal-detail.tsx`

### Screenshots
Saved in `plans/native-ai-catalog/reports/12-screens/` and visually inspected at both 1280 px and 390 px:
- `report-developer-1280.png`, `report-developer-390.png`
- `report-family-1280.png`, `report-family-390.png`
- `report-model-1280.png`, `report-model-390.png`
- `report-effort-1280.png`, `report-effort-390.png`
- `issue-usage-1280.png`, `issue-usage-390.png`

## Example report response row

Example `AiDeliveryUsageRow` returned by `retrieveAiUsage` (and serialized as cells in `POST /v1/organizations/:organizationId/reports/run` for `model-usage` / `effort-usage`):

```json
{
  "key": "claude-sonnet-5-5",
  "label": "Claude Sonnet 5.5",
  "requested": false,
  "executions": 15,
  "orchestrator": 2,
  "implementer": 9,
  "reviewer": 3,
  "researcher": 1,
  "verifier": 0,
  "completed": 14,
  "failed": 1,
  "finalReports": 13,
  "averageDurationMs": 48300,
  "distinctRuns": 6,
  "distinctIssues": 6,
  "inputTokens": 1650000,
  "cachedInputTokens": 1155000,
  "outputTokens": 170000,
  "reasoningTokens": 30000,
  "cost": "4.72000000",
  "unpricedExecutions": 2,
  "costBasis": "api-equivalent"
}
```

## Verification table

All commands ran with `PROJECTS_DATABASE_URL=postgresql://invalid:invalid@127.0.0.1:9/none` and `PROJECTS_DIRECT_DATABASE_URL=postgresql://invalid:invalid@127.0.0.1:9/none`.

| Check | Command | Result | Status |
| --- | --- | --- | --- |
| API reports + statistics vitest | `cd apps/api && npx vitest run src/modules/reports src/modules/statistics --maxWorkers=1` | Passed: 19 passed, 1 skipped (DB integration); 267 passed, 7 skipped (57.37s) | observed |
| SDK reports + metrics vitest | `cd sdk && npx vitest run src/reports/reports.test.ts --maxWorkers=1` and `npx vitest run src/metrics --maxWorkers=1` | Passed: 1 file / 40 tests (reports) + 6 files / 205 tests (metrics) | observed |
| Web reports + AI usage summary vitest | `npx vitest run src/features/reports src/features/delivery/components/ai-usage-summary --maxWorkers=1` | Passed: 21 test files, 107 tests (40.76s) | observed |
| Web AI delivery page, export route, Issue & Goal tests | `npx vitest run src/features/reports/components/ai-delivery-data.test.tsx src/features/delivery/components/ai-usage-summary.test.tsx "src/app/(app)/issues/[issueRef]/_components/issue-detail-data.test.tsx" "src/app/(app)/goals/[goalId]/_components/goal-detail.test.tsx" "src/app/(app)/reports/ai-delivery/page.test.tsx" "src/app/api/reports/ai-delivery" --maxWorkers=1` | Passed across all runs (0 failures after visual polish re-run: 2 files / 14 tests passed) | observed |
| ESLint on changed web files | `npx eslint <16 changed web files>` | Passed: exit 0, 0 errors, 0 warnings | observed |
| Playwright Chromium screenshots (1280 px & 390 px) | Vitest browser mode (`@vitest/browser-playwright`, Chromium) | Passed: 2/2 capture specs, 10 PNGs saved to `plans/native-ai-catalog/reports/12-screens/` and visually verified | observed |
| SDK typecheck | `eight76 heavy --class check -- pnpm --filter @876/projects typecheck` (default 2 GB, 3072 MB, 4096 MB) | Exit 134 (V8 heap limit at default 2 GB) / Exit 137 (host kernel OOM killer at 3072–4096 MB; `hz-main` swap saturated at 4095/4095 MB) | could-not-run-here |
| API typecheck | `NODE_OPTIONS=--max-old-space-size=4096 eight76 heavy --class check -- pnpm --filter @876/projects-api typecheck` | Blocked behind SDK OOM (exit 137) under saturated `hz-main` swap (4095/4095 MB) | could-not-run-here |
| MCP typecheck | `eight76 heavy --class check -- pnpm --dir mcp typecheck` | Exit 134 (V8 heap limit at 2044 MB under saturated `hz-main` swap) | could-not-run-here |
| Web typecheck | `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit -p tsconfig.json` | Not run after SDK/MCP `tsc` hit host OOM with swap 4095/4095 MB full | could-not-run-here |
| `docs.check` workflow | `projects_workflow(name: "docs.check", input: { project: "PROJ", paths: [...] })` | Refused by 876 delegated credential: `project is outside the authorized scope` (`docs gate: off`; docs are owned by Phase 14) | could-not-run-here |

## Deviations

1. **Launch provenance column name:** `apps/api/prisma/schema/delivery.prisma` defines `ExecutionLaunchProvenance.requestedEffort` (`requested_effort`), not `reasoningEffort`. `buildAiUsageQuery` and the metric SQL runners use `COALESCE(e.reasoning_canonical, lp.requested_effort)` as verified against the schema.
2. **Platform metric schema extension for D14:** `sdk/src/metrics/definition.ts` previously rejected `unit !== 'count'` on `platform` scope, and `sdk/src/metrics/query.ts` omitted `breakdown` and `limit` from `platformMetricQuerySchema`. Updated both to permit `unit: 'money'` (grouped currency) and non-organization catalog breakdowns + `limit` at platform scope while strictly continuing to reject any breakdown matching `/organi[sz]ation/`, filters, and time series.
3. **Report registry money column type:** `apps/api/src/modules/reports/report-result.ts` parses `type: 'money'` cells with `BigInt(...)` (integer minor units). Because AI usage report rows return USD decimal strings (`"4.72000000"`) per the Brief, `cost` in `sdk/src/reports/registry/executions.ts` uses `type: 'string', align: 'right'` so CSV export and sorting work without throwing `BigInt` syntax errors, while `ai-api-equivalent-cost` and `ai-api-equivalent-cost-platform` metrics compute exact SQL minor-unit integer strings (`::bigint::text`) matching `metricGroupSchema`.
4. **Screenshot harness:** Captured the 10 Playwright Chromium screenshots via Vitest browser mode (`@vitest/browser-playwright`) importing real `src/app/globals.css` and components against mocked SDK responses (matching Phase 10's verified approach), then removed the temporary harness directory.

## Known limitations

- **Full `tsc --noEmit` typechecks blocked by `hz-main` swap saturation:** `hz-main` had 4095/4095 MB swap used (0 MB free swap) during verification, causing V8 heap / kernel OOM exits (134/137) on full `tsc --noEmit` runs for SDK, API, MCP, and web. The orchestrator should run the four typechecks once host memory clears.
- **Database integration tests not run:** Per constraints (`PROJECTS_DATABASE_URL=postgresql://invalid:invalid@127.0.0.1:9/none`), `reports-ai.integration.test.ts` was skipped; all SQL changes are covered by SQL-builder unit tests.
- **Unrelated uncommitted working-tree changes:** `/root/wt/native-ai-catalog` contains uncommitted sibling-phase changes (`apps/api/src/modules/ai-catalog/**`, `cli/**`, `src/ai/catalog/**`, `src/app/(app)/runs/ai-catalog/**`, etc.); none of those forbidden paths were edited or reverted.
