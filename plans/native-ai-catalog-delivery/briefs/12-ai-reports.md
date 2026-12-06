# Report AI work by developer, family tree, model, effort and API-equivalent cost

Issue: PROJ-365 · Plan: Native AI catalog, Phase 12 · Worker: Gemini `gemini-4-neon` xhigh on agy2

## Objective

Organizations see which models did their work, at which effort, and what it would have cost at API prices. They can drill from developer to family to model to effort. Issues and Goals show their AI usage. The platform sees which models are used most across organizations, as aggregates only (D14).

## Where you work

Only in `/root/wt/native-ai-catalog` (branch `feat/native-ai-catalog`, Phases 1–4, 7 and 9 committed; Phase 10 may be committed too). Read `D04`, `D11`, `D14` and `D17` in `plans/native-ai-catalog/decisions/`, and the Phase 7 report. Work in the step order below. After each step, run its check and add a line to your report, so a partial report is useful if your quota runs out.

## Facts you need (verified 2026-12-06)

**The AI report query: `apps/api/src/modules/reports/reports.ai-repository.ts` (367 lines)**

- `usageColumns` (line 109) maps each `AiUsageDimension` to an execution column. The dimensions are:
  - models: `model`, `canonical-model`, `reported-model`, `model-family`, `model-developer`, `model-provider`, `gateway-provider`;
  - harnesses: `harness-organization`, `harness`, `controller`;
  - other: `developer` and `provider` (duplicates of `model-developer` and `model-provider`), `route`, `reasoning` (`e.reasoning_canonical`).
- `buildAiUsageQuery` groups executions per dimension, with counts by role and status, final reports, average duration, distinct runs and distinct Issues. Labels are just keys.
- The dimension type is `AiDeliveryUsageReport['dimension']` in `sdk/src/types.ts`.

**Other report pieces**

- Report page: `src/app/(app)/reports/ai-delivery/page.tsx`, with data and UI in `src/features/reports/components/ai-delivery-data.tsx` (713 lines).
- Executions: `model_family` holds the leaf family key (Phase 1). `AiModelFamily.parent_key` gives the tree.
- Launch provenance holds the requested effort. Find the table and column in `apps/api/prisma/schema/delivery.prisma` (`ExecutionLaunchProvenance`, field `reasoningEffort`); D17 says use it, labelled "requested", when `reasoning_canonical` is null.
- Cost: `ExecutionUsage` (`calculated_cost`, `reported_cost`, token columns), one row per execution.
- Phase 7 added the usage summary with `costBasis`, `cost`, `unpricedObservations`, `cacheHitRate` and `cacheSavings`, plus `issueId`/`goalId` filters that include child executions.

**Metrics**

- Registry: `sdk/src/metrics/registry/{executions,fleet,goals,issues,platform,projects}.ts`.
- `platform.ts` defines `organizations-active`, `users-active` and `executions-recorded` with `scopes: ['platform']` and `permission: 'projects.platform.manage'`.
- The server is `apps/api/src/modules/statistics/`: `platform-statistics.{routes,controller,service,repository}.ts` under `/v1/platform`, guarded by `requireInternalKey`; organization metric runners are in `execution-metric-runners.ts`. Read how `executions-recorded` is computed and copy that pattern.

**Web components**

- Phase 10's `ModelName` is `src/ai/catalog/model-name.tsx`, if committed; otherwise render the name and add a TODO-free plain fallback.
- `formatUsd` is in `src/features/delivery/components/timeline/timeline-model.ts`.
- Issue detail and Goal detail pages: grep `src/app/(app)/issues/[` and `src/app/(app)/goals/[` for the page components and their right-hand panels.

## Steps

### Step 1. Dimensions and labels

- In `usageColumns`, remove the duplicates `developer` and `provider` (keep `model-developer` and `model-provider`), and update the SDK enum and every caller.
- Add these dimensions:
  - `model-family-root`: the top ancestor of `e.model_family`, through a recursive CTE over `projects_ai_model_families`;
  - `model-effort`: `canonical_model_key || ' · ' || effort`, where effort is `COALESCE(e.reasoning_canonical, requested_effort)`.
- Change `reasoning` to use the same `COALESCE`. Return a `requested: boolean` flag on rows where only the requested value was available.
- **Labels:** join the catalog names (model name, family name, organization name, harness name) so `label` is human-readable. Unknown keys keep the key as label, and the `unknown` bucket's label is "Unknown".
- Check: `npx vitest run apps/api/src/modules/reports --maxWorkers=1`.

### Step 2. Tokens and cost on every row

- Add these columns to `buildAiUsageQuery` through a join to `ExecutionUsage`:
  - `inputTokens`, `cachedInputTokens`, `outputTokens`, `reasoningTokens`;
  - `cost` (the sum of `COALESCE(reported_cost, calculated_cost)`, as a decimal string);
  - `unpricedExecutions` (count where both are null);
  - `costBasis` (`reported`, `api-equivalent`, `mixed` or `unknown`, by the same rule as Phase 7).
- Update the SDK row schema. Cost stays a decimal string in the API, and the web formats it.
- Check: the report tests, updated for the new columns.

### Step 3. Tree filters

- `AiReportFilter` gains:
  - `developer`;
  - `family`, which matches executions whose family is this family or any descendant;
  - `model`;
  - `effort`.
- Add the filters to the route schema and the SDK. This lets the page drill developer → family → model → effort.
- Check: tests for the family-descendant filter SQL, using the same SQL-builder test approach as the existing tests.

### Step 4. The AI delivery report page

In `ai-delivery-data.tsx` and `page.tsx`:

- **Breakdown selector:** Developer, Family, Model, Effort, Model and effort, Harness, Provider.
- **Breadcrumb drill-down:** clicking a Developer row filters by developer and switches to Family. A Family row filters by family and shows its child families when there are some, otherwise Model. A Model row filters by model and switches to Effort. The breadcrumb ("All developers › Anthropic › Claude › Claude Sonnet") resets to each level.
- **Columns:** Executions, Completed, Failed, Issues, Tokens, Cost, Avg duration.
  - Cost shows the basis label ("API-equivalent", "Reported", "Mixed" or "Unknown"), and "excludes N unpriced" when `unpricedExecutions > 0`.
  - Effort values from requests show "(requested)".
- **Headline numbers** at the top: Executions, Models used, API-equivalent cost (with the unpriced note), and Cache hit rate (from the Phase 7 usage summary for the same range).
- Model rows render `ModelName`.
- Keep the existing retry and orchestrator sections.
- At 390 px, the table becomes stacked rows.
- Check: `npx vitest run src/features/reports --maxWorkers=1`, with tests for the drill-down state and the cost labels.

### Step 5. Issue and Goal AI usage

- Add `src/features/delivery/components/ai-usage-summary.tsx`. It takes `{ scope: { issueId } | { goalId } }` and loads the Phase 7 usage summary grouped by `model`, through a route handler or server props (follow how the Issue page loads other delivery data).
- It shows:
  - total executions, total tokens, and the cost with its basis and unpriced note;
  - the cache hit rate;
  - a short list of models with effort and their share of tokens.
- It says "Includes delegated work" in muted text.
- Hidden when there are no executions.
- Add it to the Issue detail side panel and the Goal overview, next to existing delivery or run information. Don't restructure those pages.
- Check: component tests (empty, partial pricing, unknown).

### Step 6. Metrics (D14)

- New `sdk/src/metrics/registry/ai.ts`, registered with the others:
  - `ai-executions`: count of executions; scopes organization and project; breakdowns `model`, `model-family`, `model-developer`, `harness` and `reasoning`; flow by `created-at`.
  - `ai-api-equivalent-cost`: unit money. Use the registry's money unit and currency rules; read `definition.ts`. Sum of calculated plus reported cost; breakdown `model-developer`; scopes organization and project.
- In `platform.ts`, add:
  - `ai-executions-platform`, with the same breakdowns;
  - `ai-organizations-by-model`: distinct organizations per model, breakdown `model`, top 50;
  - `ai-api-equivalent-cost-platform`, with breakdown `model-developer`.
  - Each has an `inclusion` sentence ending "Platform scope only; never names an organization.".
- Implement the runners in `execution-metric-runners.ts` and in the platform-statistics repository as aggregate SQL. Never select organization IDs into the result. Breakdown keys are catalog keys, labelled through the catalog.
- Check: `npx vitest run apps/api/src/modules/statistics --maxWorkers=1`, with tests that the platform results contain no tenant IDs and that breakdown labels resolve.

## Constraints

- Before any command, set `PROJECTS_DATABASE_URL` and `PROJECTS_DIRECT_DATABASE_URL` to `postgresql://invalid:invalid@127.0.0.1:9/none`. Don't run `*-db` or integration test configs.
- No Prisma schema changes and no migrations.
- Money: decimal strings from SQL (`::text`) to the web, with no float sums on the server.
- Don't edit `apps/api/src/modules/ai-catalog/**`, `apps/api/src/modules/delivery/delivery.usage.ts`, `cli/**`, `mcp/**` (except type fixes forced by the SDK enum change), or `src/ai/catalog/**` (Phase 10).
- Pre-launch: no compatibility aliases for the removed `developer` and `provider` dimensions.
- Heavy commands only through `eight76 heavy --class check -- <command>`; vitest by path with `--maxWorkers=1`. Don't run the whole web suite.
- Don't commit, push, switch branches, stash or reset.

## Out of scope

Subscription value (D13 later), the comparison view, CSV export changes beyond adding the new columns to an existing export (if one exists, include them), and Console's display of platform metrics (Console reads them through its own adapter).

## Verification

Run and report each with its real output:

- `pnpm --filter @876/projects typecheck`, `pnpm --filter @876/projects-api typecheck`, `pnpm --dir mcp typecheck`
- web: `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit -p tsconfig.json`
- `npx vitest run apps/api/src/modules/reports apps/api/src/modules/statistics --maxWorkers=1` (from `apps/api`)
- `npx vitest run src/features/reports src/features/delivery/components/ai-usage-summary --maxWorkers=1`
- Screenshots at 390 px and 1280 px of the report at each drill level and of the Issue usage block. Save them in `plans/native-ai-catalog/reports/12-screens/`.

## Deliverables

Write `plans/native-ai-catalog/reports/12-ai-reports.md`: Summary, one line per step with its check result, Changed files, an example report response row, Verification table, Deviations, Known limitations.
