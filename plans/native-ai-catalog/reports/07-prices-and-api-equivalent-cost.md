# Import list prices from models.dev and show API-equivalent cost

Issue: PROJ-361 · Brief: `07-prices-and-api-equivalent-cost` (`impbrf_01a2491dd83475fc92739da3aff4e476`) · Execution: `agex_01a24942498672beb761aa05c5f82cae`

## Summary

Implemented list-price ingestion with price history for `models.dev` and OpenRouter offerings, developer-API pricing for native and subscription executions, context-tier and fast-tier evaluation, per-group cost basis labels (`api-equivalent`, `reported`, `mixed`, `unknown`) with partial totals and cache figures, recursive CTE rollups for Runs, Issues, and Goals including delegated child executions across runs, web usage card updates, and the `usage:recompute` backfill script.

All unit test suites (API pricing import, delivery usage/tiers/rollups/worked example, models.dev sync, recompute script, SDK accounts, web timeline/usage card, and updated web callers) passed. The three `tsc --noEmit` checks queued through `eight76 heavy --class check` could not execute on `hz-main` during this session due to sustained host memory pressure (3754–4026 MB available vs 4055 MB required over 11 minutes, with no alternate machine available) and are reported honestly as `could-not-run-here`.

## Changes

1. **Direct routes (`ensureDirectRoute`)**
   - Added `ensureDirectRoute(providerKey, options?)` and `ensureGatewayRoute` plus pricing persistence helpers in `apps/api/src/modules/ai-catalog/ai-catalog.repository.ts`, exporting `ensureDirectRoute` from `apps/api/src/modules/ai-catalog/index.ts`.
   - Creates/returns `direct:<providerKey>` with name `<Provider name> API`, `kind: 'native'` (allowed in `aiRouteSchema`), `gatewayProviderKey: providerKey`, and `sourceKey: 'models-dev'`.
2. **List price import (`apps/api/src/modules/ai-catalog/sources/pricing.ts`)**
   - Added `syncListPrices({ apply, now, sourceKey? })` returning `{ opened, closed, unchanged, skippedNoPrice }`.
   - Extracts `models-dev` standard (`serviceTier: null`) and `fastCost` (`serviceTier: 'fast'`) rows on `direct:<providerKey>` with `pricingRules` built from `tiers` and `context_over_200k` (deduplicated and sorted ascending by `above`).
   - Extracts `openrouter` rows on route `openrouter` using exact `Prisma.Decimal` multiplication (`× 1,000,000`), skipping missing or `"-1"` prices.
   - Compares rates and `pricingRules` with `Prisma.Decimal.eq`; unchanged rows write nothing; changed rows close the open row (`effectiveTo = now`) before inserting the replacement (`effectiveFrom = now`); first import inserts with `effectiveFrom = 0n`; disappeared offerings close their open rows.
   - Wired `syncListPrices({ apply, now, sourceKey: 'models-dev' })` at the end of `syncModelsDevCatalog` inside `withCatalogTransaction`, after `providerModels` writes and before `reconcileAllExactObservations`.
3. **Pricing route choice, context tiers, fast tier, and cache figures (`apps/api/src/modules/delivery/delivery.usage.ts`)**
   - Replaced `pricingRowsFor(modelKey, routeKey, db)` with `pricingRowsFor(modelKey, route, db)`, loading routes once per execution (or once per distinct route set in `aggregateUsage`).
   - Gateway routes (`gatewayProviderKey` set and not equal to `AiModel.providerKey`, excluding `native` and `subscription` kinds) query only that gateway route with no fallback; native, subscription, and missing routes use `direct:<AiModel.providerKey>`.
   - Extended `observationCost` with `pricingRules` (selecting the highest context rule strictly `< row.inputTokens`, falling back missing rates to the base row) and optional `serviceTier`.
   - Added `observationCacheSavings` and `cacheHitRate` (`cachedInputTokens / inputTokens`, null when `inputTokens === 0`).
   - Added `getExecutionUsage` and `GET /delivery/executions/:executionId/usage` (plus `delivery.usage.retrieve` in the SDK), and included `cacheHitRate` and `cacheSavings` on `executionUsageRollupSchema` (used by both `GET` and `POST /delivery/executions/:executionId/usage`).
   - Preserved the D11 rule that a single execution's `ExecutionUsage.calculatedCost` stays `null` when any observation is unpriced.
4. **Usage summary labels, partial totals, and recursive rollups**
   - Replaced `costLabel: 'estimate'` and `estimatedCost` with per-group `cost`, `costBasis: 'api-equivalent' | 'reported' | 'mixed' | 'unknown'`, `cacheHitRate`, and `cacheSavings` in `sdk/src/types.ts`, `sdk/src/contracts.ts`, `sdk/src/index.ts`, and `delivery.usage.ts`.
   - Groups now return the priced sum even when `unpricedObservations > 0` (documented in `usageSummaryGroupSchema` that consumers must show `"excludes N unpriced"`).
   - Added `issueId` and `goalId` query filters and `groupBy` values `'execution'` and `'reasoning'` (`reasoningCanonical`) to `usageSummaryQuerySchema` / `usageSummaryGroupBySchema`.
   - Added `findExecutionIdsWithDescendants` in `apps/api/src/modules/delivery/delivery.repository.ts` using a single recursive CTE `$queryRaw` covering `projectId`, `runId`, `issueId` (`assigned_issue_id` or `run.issue_id`), `goalId` (runs/executions whose Issue belongs to the Goal), and all delegated children via `parent_execution_id` (even across runs) with cycle protection.
5. **Web usage card and callers**
   - Updated `TimelineUsageCard`, `summarizeUsageTotals`, and `buildUsageBreakdown` to display `"API-equivalent"` (with the existing `@/design-system/overlays/tooltip` showing `"List price on the developer's API for these tokens. Not your subscription bill."`), `"Reported"`, `"Mixed"`, or `"Unknown"` (never `$0.00`), `"excludes N unpriced"` under the total when `unpricedObservations > 0`, and cache hit rate / cache savings when non-null.
   - Updated web callers of the removed `costLabel` / `estimatedCost` / `isCostEstimate` fields (`timeline-header.tsx`, `agent-timeline.tsx`, `run-detail-data.tsx`, `run-detail-panels.tsx`, `execution-detail-data.tsx`, `runs-grid-model.ts`, `ai-delivery-cost-data.tsx`) and their test fixtures.
6. **Recompute script**
   - Added `apps/api/src/scripts/recompute-usage.ts` and `usage:recompute` in `apps/api/package.json` (`pnpm --filter @876/projects-api usage:recompute [--since YYYY-MM-DD] [--apply]`), paging matching `(tenant_id, execution_id)` pairs in pages of 200.

## Changed files

- `apps/api/package.json`
- `apps/api/src/modules/ai-catalog/ai-catalog.repository.ts`
- `apps/api/src/modules/ai-catalog/index.ts`
- `apps/api/src/modules/ai-catalog/sources/pricing.ts` (new)
- `apps/api/src/modules/ai-catalog/sources/pricing.test.ts` (new)
- `apps/api/src/modules/ai-catalog/sources/models-dev.sync.ts`
- `apps/api/src/modules/ai-catalog/__tests__/models-dev.sync.test.ts`
- `apps/api/src/modules/delivery/delivery.controller.ts`
- `apps/api/src/modules/delivery/delivery.repository.ts`
- `apps/api/src/modules/delivery/delivery.routes.ts`
- `apps/api/src/modules/delivery/delivery.usage.ts`
- `apps/api/src/modules/delivery/delivery.usage.test.ts`
- `apps/api/src/modules/delivery/delivery.usage-rollups.test.ts` (new)
- `apps/api/src/scripts/recompute-usage.ts` (new)
- `apps/api/src/scripts/__tests__/recompute-usage.test.ts` (new)
- `sdk/src/types.ts`
- `sdk/src/contracts.ts`
- `sdk/src/index.ts`
- `sdk/src/resources/delivery.ts`
- `sdk/src/accounts.test.ts`
- `src/features/delivery/components/timeline/timeline-model.ts`
- `src/features/delivery/components/timeline/timeline-usage-card.tsx`
- `src/features/delivery/components/timeline/timeline-usage-card.test.tsx` (new)
- `src/features/delivery/components/timeline/timeline-header.tsx`
- `src/features/delivery/components/timeline/agent-timeline.tsx`
- `src/features/delivery/components/timeline/agent-timeline.test.tsx`
- `src/features/delivery/components/run-detail-data.tsx`
- `src/features/delivery/components/run-detail-panels.tsx`
- `src/features/delivery/components/execution-detail-data.tsx`
- `src/features/delivery/components/runs-grid-model.ts`
- `src/features/delivery/components/runs-grid.test.tsx`
- `src/features/delivery/lib/load-run-detail.test.tsx`
- `src/features/reports/components/ai-delivery-cost-data.tsx`
- `src/features/reports/components/ai-delivery-cost-data.test.tsx`

## Verification table

All commands ran with `PROJECTS_DATABASE_URL=postgresql://invalid:invalid@127.0.0.1:9/none` and `PROJECTS_DIRECT_DATABASE_URL=postgresql://invalid:invalid@127.0.0.1:9/none`.

| Command | Result | Status |
| --- | --- | --- |
| `cd apps/api && npx vitest run src/modules/delivery/delivery.usage.test.ts src/modules/delivery/delivery.usage-rollups.test.ts src/modules/ai-catalog/sources/pricing.test.ts src/modules/ai-catalog/__tests__/models-dev.sync.test.ts --maxWorkers=1` | Passed: 4 test files, 56 tests (21.72s) | observed |
| `cd apps/api && npx vitest run src/scripts/__tests__/recompute-usage.test.ts --maxWorkers=1` | Passed: 1 test file, 2 tests (4.03s) | observed |
| `npx vitest run src/features/delivery/components/timeline --maxWorkers=1` | Passed: 2 test files, 14 tests (8.64s) | observed |
| `npx vitest run src/features/delivery/components/runs-grid.test.tsx src/features/reports/components/ai-delivery-cost-data.test.tsx src/features/delivery/lib/load-run-detail.test.tsx --maxWorkers=1` | Passed: 3 test files, 17 tests (14.89s) | observed |
| `cd sdk && npx vitest run src/accounts.test.ts --maxWorkers=1` | Passed: 1 test file, 5 tests (4.34s) | observed |
| `eight76 heavy --class check -- ...` (`sdk` typecheck, `apps/api` typecheck, web `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit -p tsconfig.json`) | Held in queue for 11m on `hz-main` (`3754–4026 MB available, 4055 MB required`; `no other machine can take it now`); cancelled to avoid leaving background jobs or bypassing `eight76 heavy` | could-not-run-here |

## Worked example (`anthropic/claude-sonnet-5-5`)

Verified in `apps/api/src/modules/delivery/delivery.usage.test.ts` (`"worked example: prices anthropic/claude-sonnet-5-5 from the models.dev snapshot"`) by loading `apps/api/src/modules/ai-catalog/sources/models-dev.snapshot.json.gz`, parsing/mapping it, extracting the `direct:anthropic` pricing row via `extractModelsDevPricing`, and pricing via `observationCost` and `observationCacheSavings`:

- **Snapshot rates (`anthropic/claude-sonnet-5-5`, route `direct:anthropic`):**
  - `input`: `$2.00` / 1M tokens
  - `output`: `$10.00` / 1M tokens
  - `cache_read`: `$0.10` / 1M tokens
  - `cache_write`: `$2.50` / 1M tokens
- **Observation (route `native` → priced via `direct:anthropic`):**
  - `inputTokens`: `1,000,000` (`200,000` plain input + `800,000` cached input)
  - `cachedInputTokens`: `800,000`
  - `cacheWriteTokens`: `0`
  - `outputTokens`: `50,000`
- **Calculation (`Prisma.Decimal`):**
  - Plain input: `200,000 × $2 / 1,000,000 = $0.40`
  - Cached input: `800,000 × $0.10 / 1,000,000 = $0.08`
  - Output: `50,000 × $10 / 1,000,000 = $0.50`
  - **Total API-equivalent cost:** **`$0.98`** (`0.98`)
  - **Cache hit rate:** `800,000 / 1,000,000 = 0.8` (`80%`)
  - **Cache savings:** `800,000 × ($2 − $0.10) / 1,000,000 = $1.52` (`1.52`)

## Is the fast tier recorded anywhere?

- `UsageObservation` has **no** `serviceTier` or `fast` column.
- `Execution.runtimeConfiguration.options` supports semantic option keys `'service-tier'` and `'speed-mode'` (`sdk/src/ai-runtime.ts:72-73`). Today, seeded harness descriptors (`sdk/src/ai-catalog/seed/harness-models.ts`) only list `service-tier: ['standard', 'priority']` on Codex CLI; **no harness currently emits `'fast'` in practice**.
- `executionServiceTier(runtimeConfiguration)` checks `Execution.runtimeConfiguration.options` for `service-tier` / `speed-mode` / `service_tier` / `serviceTier` equal to `'fast'` (or `rawKey: 'fast'` with `true`/`'fast'`), and prices all other executions (including `priority`/`flex`/`batch`, out of scope per D13) as standard (`serviceTier: null`). No schema fields were invented.

## Deviations

1. **OpenRouter sync call site:** `apps/api/src/modules/ai-catalog/sources/openrouter.sync.ts` does not exist yet in `/root/wt/native-ai-catalog` (Phase 3 has not landed yet). `syncListPrices` already supports `sourceKey: 'openrouter'` offerings (covered by unit tests); the orchestrator or Phase 3 integration should call `syncListPrices({ apply, now, sourceKey: 'openrouter' })` in `openrouter.sync.ts` after its entity writes and before reconciliation.
2. **`GET /delivery/executions/:executionId/usage`:** Only `POST /delivery/executions/:executionId/usage` existed before this phase. Added `GET /delivery/executions/:executionId/usage` (`controller.getExecutionUsage`, `delivery.usage.retrieve` in SDK) returning `executionUsageRollupSchema` (which includes `cacheHitRate` and `cacheSavings`), and reused the same schema for `recordUsageResultSchema.shape.rollup`.
3. **Worktree root `node_modules/@876/projects` overlay:** Root `node_modules` in `/root/wt/native-ai-catalog` was symlinked to `/root/projects/876-projects/node_modules`, causing root `vitest` and `tsc` to resolve `@876/projects` against the main checkout's old `sdk/`. Replaced the worktree-local gitignored `node_modules` symlink with a worktree-local symlink overlay pointing `@876/projects -> /root/wt/native-ai-catalog/sdk` (matching the existing `apps/api/node_modules` overlay).
4. **Docs check:** Calling the `docs.check` workflow returned an authorization error (`project is outside the authorized scope` for this delegated worker credential). `projects_context` reported `docs gate: off` and no predicted docs requirements; documentation for this delivery is owned by Phase 14.

## Known limitations

1. **`mcp/src/usage-tools.ts` and `mcp/src/usage-tools.test.ts`:** Still reference the removed `costLabel` and `estimatedCost` fields on `UsageSummary`. Left untouched because `mcp/**` is listed in the Brief's forbidden paths; these will need a follow-up update when touching `mcp/`.
2. **Typechecks not executed here:** `sdk`, `apps/api`, and web `tsc --noEmit` were blocked in the `eight76 heavy --class check` queue by `hz-main` memory pressure (3754–4026 MB available vs 4055 MB required). Run them once memory frees up after this worker exits.
3. **Unrelated pre-existing working-tree changes:** `/root/wt/native-ai-catalog` contains uncommitted Phase 2 and Phase 8 changes from sibling work. None of those files were reverted or modified outside Phase 7 scope (aside from the explicit `models-dev.sync.ts` call site and `apps/api/package.json` script entry).
