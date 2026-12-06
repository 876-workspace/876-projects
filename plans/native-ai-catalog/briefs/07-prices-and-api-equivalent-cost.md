# Import list prices from models.dev and show API-equivalent cost

Issue: PROJ-361 · Plan: Native AI catalog, Phase 7 · Worker: Codex `gpt-6.1-terra` high

## Objective

The cost engine exists, but `AiModelRoutePricing` is empty, so every cost is null. This phase does four things:

- Imports list prices with history from the models.dev offerings stored in Phase 2.
- Prices subscription and native executions at the developer's own API price.
- Applies context tiers and the fast tier.
- Returns API-equivalent, reported and unknown costs with labels, partial-pricing counts and cache figures, rolled up over Runs, Issues and Goals, including delegated child executions.

The web usage card switches to the new labels. Issue and Goal displays are Phase 12.

## Where you work

Only in `/root/wt/native-ai-catalog` (branch `feat/native-ai-catalog`, Phases 1 and 2 committed). Read `D11` in `plans/native-ai-catalog/decisions/` closely; it is the specification for this phase. Read `.agents/rules/` money guidance through `.agents/rules/database-schema.md` ("Money and numbers"). Another worker may run Phase 3 (`apps/api/src/modules/ai-catalog/ai-catalog.{resolver,attribution,reconciliation,observation-repository}.ts`, `sources/openrouter*`) or Phase 4 (seed, `sdk/src/delivery-catalog.ts`). Don't edit those files.

## Facts you need (verified 2026-12-06)

**`apps/api/src/modules/delivery/delivery.usage.ts`**

- `priceAt(rows, observedAt)` picks the row with `effectiveFrom <= observedAt < effectiveTo`, newest first.
- `pricingRowsFor(modelKey, routeKey, db)` (line 82):
  - with a route, it returns that route's rows;
  - without one, it returns rows whose `route.gatewayProviderKey` equals the model's `providerKey`, and only if they come from one route.
- `observationCost(row, price)` (line 103) treats `inputTokens` as including cache reads and writes. It charges plain input at the input rate, cache reads at the cached rate (falling back to the input rate) and cache writes at the write rate (falling back to the input rate), plus output, all divided by one million.
- `recomputeExecutionUsage` is the only writer of `ExecutionUsage` (`input`, `cachedInput`, `output`, `reasoning` tokens, `cacheWrites`, `cacheReads`, `reportedCost`, `calculatedCost`, `pricingId`). It leaves `calculatedCost` null when any observation is unpriced.
- The usage summary (around lines 600–810) returns groups with `estimatedCost` (null when any observation is unpriced), `currency`, `unpricedObservations` and `costLabel: 'estimate'`.
- `ROLLUP_QUALITIES = ['reported', 'estimated']` at line 31.

**Data**

- `Execution` has `routeKey`, `canonicalModelKey`, `modelProviderKey`, `parentExecutionId` (check the exact name in `apps/api/prisma/schema/delivery.prisma`, line 520 onward), `runId` and `assignedIssueId`.
- `UsageObservation` has `inputTokens`, `cachedInputTokens`, `cacheWriteTokens`, `outputTokens`, `reasoningTokens`, `reportedCost`, `observedAt` and `quality`.
- Routes:
  - `native` has kind `native` and no gateway provider (see `sdk/src/ai-catalog/seed/routes.ts`);
  - subscription routes have kind `subscription`;
  - gateway routes (`openrouter` and so on) have `gatewayProviderKey`.
  - Executions launched through Claude Code, Codex or Antigravity on a subscription record route `native`, or the harness's subscription route.
- Phase 1 added `AiModelRoutePricing.pricingRules Json @default("[]")`, `reasoningPerMillion`, a partial unique index (one open row per model, route and tier), and a `service_tier` check (`fast|priority|flex|batch`).
- Phase 2 stored each models.dev offering as an `AiProviderModel` (`providerKey`, `modelKey`, `rawModelIdentifier`), with the raw upstream `cost` and `fastCost` in `metadata`:
  - `cost` is `{ input, output, cache_read?, cache_write?, reasoning?, context_over_200k?: {...}, tiers?: [{ tier: { type: 'context', size }, input, output, cache_read?, cache_write? }] }` in USD per million;
  - `fastCost` has the same shape.
- Phase 3 stores OpenRouter offerings' raw `pricing`: per-token decimal strings `prompt`, `completion`, `input_cache_read` and `input_cache_write`, where `"-1"` means variable.

**Web**

- `src/features/delivery/components/timeline/timeline-usage-card.tsx` (`TimelineUsageCard`) shows tokens and the "estimated cost".
- `summarizeUsageTotals` in `src/features/delivery/components/timeline/timeline-model.ts:525` returns a null total when any group is unpriced.
- `formatUsd` is in the same file.
- Run detail (`run-detail-data.tsx:386`, `run-detail-panels.tsx:1363`) and execution detail (`execution-detail-data.tsx:645`) pass `totalCostUsd`.

## Requirements

1. **Direct routes.**
   - Add `ensureDirectRoute(providerKey)` in the ai-catalog module (exported from its `index.ts`). It creates or returns route `direct:<providerKey>`, with name `<Provider name> API`, `kind: 'native'` (check the route kind `CHECK` and `sdk` union; if `native` is wrong, use the closest allowed value and report it), `gatewayProviderKey: providerKey` and `sourceKey: 'models-dev'`.
2. **Price import:** `apps/api/src/modules/ai-catalog/sources/pricing.ts`, `syncListPrices({ apply, now })`, called at the end of the models.dev sync and of the OpenRouter sync (after their entity writes and before reconciliation).
   - **models.dev:** for each `AiProviderModel` with `sourceKey: 'models-dev'` and `metadata.cost.input` and `metadata.cost.output` present, build the standard row and, when `metadata.fastCost` is present, a `serviceTier: 'fast'` row:
     - `modelKey`; `routeKey` = `direct:<providerKey>`; `providerKey`;
     - `inputPerMillion`, `outputPerMillion`, `cachedInputPerMillion` = `cache_read`, `cacheWritePerMillion` = `cache_write` and `reasoningPerMillion` = `reasoning`;
     - `currency: 'USD'`; `sourceKey: 'models-dev'`.
   - **OpenRouter:** the same for `sourceKey: 'openrouter'` offerings. Each price is the decimal string × 1,000,000, done as `Prisma.Decimal` (never JavaScript floats). A `"-1"` or missing price means no row. The route is `openrouter` (the existing gateway route), not `direct:openrouter`.
   - **Pricing rules:** `pricingRules` holds `[{ type: 'context', above: <size>, input, output, cacheRead?, cacheWrite? }]` from `tiers`, plus `context_over_200k` as `{ type: 'context', above: 200000, ... }`, sorted by `above`.
   - **History (D11):**
     - Compare the incoming row with the open row (`effectiveTo` null) for the same model, route and tier, on the rates and `pricingRules`.
     - If they're equal, write nothing.
     - If they differ, set the open row's `effectiveTo = now` and insert a new row with `effectiveFrom = now`.
     - The first import for a pair inserts with `effectiveFrom = 0`, so past executions are priced.
     - Rows are never updated in place otherwise. An offering that disappears closes its open row.
     - Do all of this in the sync's transaction.
     - Rates are compared as decimals (`Decimal.eq`), not strings.
   - Return counts: `opened`, `closed`, `unchanged`, `skippedNoPrice`.
3. **Which price applies.** Replace `pricingRowsFor` with `pricingRowsFor(modelKey, route, db)`, where `route` is the execution's route row (or null):
   - A gateway route (`gatewayProviderKey` set and not equal to the model's developer provider) uses that route's rows. If none exist, the execution is unpriced; never fall back to another provider.
   - A native, subscription or missing route uses `direct:<developer provider key>`, where the developer provider is `AiModel.providerKey` (models.dev sets it to the lab's provider). That gives the developer's own API price (D11).
   - Load the route once per execution, not per observation.
4. **Tiers.**
   - `observationCost` gains an optional `serviceTier` and the row's `pricingRules`.
   - For context rules, pick the highest rule whose `above` is strictly less than `row.inputTokens` (which includes cached input) and use its rates for the whole observation. Rates missing from the rule fall back to the base row.
   - The fast tier applies only when the observation or execution records it. Look for `serviceTier` or `fast` in `UsageObservation` or `Execution.runtimeConfiguration` options. If no data records the tier today, price everything as standard and say so in the report; don't invent a field.
5. **Labels and partial totals.**
   - Change `costLabel: 'estimate'` to a per-group `costBasis: 'api-equivalent' | 'reported' | 'mixed' | 'unknown'`:
     - `reported` when every observation in the group has `reportedCost` from a metered route;
     - `api-equivalent` when all are calculated;
     - `mixed` when both;
     - `unknown` when nothing is priced.
   - `estimatedCost` becomes `cost`. It is the priced sum even when some observations are unpriced, and `unpricedObservations` keeps the count. Remove the "null while any unpriced" rule for groups, and say in the schema comment that a consumer must show "excludes N unpriced".
   - A single execution's `ExecutionUsage.calculatedCost` stays null when any of its observations is unpriced (D11: a single execution shows Unknown).
   - Update `usageSummaryGroupSchema` and `usageSummarySchema` in `sdk/src/types.ts` to match: remove `costLabel` and add the per-group `costBasis`.
6. **Cache figures.**
   - Add `cacheHitRate` (`cachedInputTokens / inputTokens`, null when `inputTokens` is 0) and `cacheSavings` (sum over priced observations of `cachedInputTokens × (input rate − cached rate) / 1e6`, or null when no observation is priced) to each usage summary group.
   - Add the same to the per-execution usage response (`GET /delivery/executions/:executionId/usage`; find its schema in `sdk/src/types.ts`).
7. **Rollups including delegated work.**
   - `GET /delivery/usage/summary` gains `issueId` and `goalId` filters, next to `projectId` and `runId`. An Issue covers executions whose `assignedIssueId` is the Issue, or whose run's `issueId` is the Issue. A Goal covers executions of runs whose Issue belongs to the Goal (check how Issues link to Goals in the Issue schema).
   - Every filter includes child executions: those whose `parentExecutionId` chain leads to an included execution, even in another run. Implement this with a recursive CTE in one `$queryRaw` in `delivery.repository.ts`, never by loading executions in a loop.
   - Add `groupBy` values `execution` and `reasoning` (by `reasoningCanonical`) to `usageSummaryGroupBySchema`.
8. **Web usage card.**
   - In `TimelineUsageCard` and `summarizeUsageTotals`, show the priced total with a label from the basis: "API-equivalent" (with a tooltip: "List price on the developer's API for these tokens. Not your subscription bill."), "Reported", "Mixed" or "Unknown".
   - When `unpricedObservations > 0`, show "excludes N unpriced" under the total.
   - Never render `$0.00` for unknown; show "Unknown".
   - Show the cache hit rate and cache savings when they're not null.
   - Keep the card's layout; change only the cost block. Use the existing tooltip from `src/design-system/overlays/tooltip.tsx`.
9. **Recompute.** Add `pnpm --filter @876/projects-api usage:recompute [--since YYYY-MM-DD] [--apply]` (script in `apps/api/src/scripts/`). It calls `recomputeExecutionUsage` for executions with observations since the date, in pages of 200. The orchestrator runs it once after the first price import.
10. **Tests:**
    - import: first import from 0, unchanged, a changed rate closes and opens, a disappeared offering closes, OpenRouter string conversion with `"-1"` skipped, decimal equality;
    - pricing choice: native → direct developer route, subscription → direct, gateway → gateway rows only, gateway without rows → unpriced;
    - tiers: below, exactly at the threshold (not applied), above;
    - summary: mixed basis, partial sum with an unpriced count, cache figures;
    - rollups: Issue, Goal, and a child execution in another run included;
    - the web card: Unknown, partial, API-equivalent (`timeline-usage-card` tests next to the component).

## Constraints

- Before any command, set `PROJECTS_DATABASE_URL` and `PROJECTS_DIRECT_DATABASE_URL` to `postgresql://invalid:invalid@127.0.0.1:9/none`. Never connect to a real database. Don't run `*-db` or integration test configs.
- Money: `Prisma.Decimal` throughout, with no `Number` arithmetic on rates or costs before the final response serialisation (which already converts with `toNumber()`).
- No Prisma schema changes and no migrations (Phase 1 added the columns). If something is missing, stop and report it.
- Don't edit `apps/api/src/modules/ai-catalog/ai-catalog.{resolver,attribution,reconciliation,observation-repository,seed}.ts`, `sdk/src/ai-catalog/seed/**`, `cli/**` or `mcp/**`. In `sources/`, edit only the call sites in `models-dev.sync.ts` and `openrouter.sync.ts`, plus your new `pricing.ts`.
- Pre-launch: no compatibility aliases, re-exports or version fields.
- Heavy commands only through `eight76 heavy --class check -- <command>`; vitest by path with `--maxWorkers=1`.
- Don't commit, push, switch branches, stash or reset.

## Out of scope

Service-tier multipliers (priority, flex and batch; D13), subscription value, Issue and Goal usage UI (Phase 12), model page prices (Phase 10), and the platform cost metric (Phase 12).

## Verification

Run and report each with its real output:

- `pnpm --filter @876/projects-api typecheck`, `pnpm --filter @876/projects typecheck`
- web: `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit -p tsconfig.json`
- `npx vitest run apps/api/src/modules/delivery/delivery.usage apps/api/src/modules/ai-catalog/sources --maxWorkers=1` (from `apps/api` if needed)
- `npx vitest run src/features/delivery/components/timeline --maxWorkers=1`
- A worked example in the report: an execution on route `native` with model `claude-sonnet-5-5`, 1,000,000 input tokens of which 800,000 were cached, and 50,000 output tokens. Give the rates the snapshot gives for `anthropic/claude-sonnet-5-5` and the resulting cost, computed by `observationCost` in a test.

## Deliverables

Write `plans/native-ai-catalog/reports/07-prices-and-api-equivalent-cost.md`: Summary, Changes, Changed files, Verification table, the worked example, whether the fast tier is recorded anywhere, Deviations, Known limitations.
