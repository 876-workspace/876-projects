# Phase 8a: Usage ledger (observations, rollup, pricing, limit snapshots)

Size: M. Worker: **Claude Code Sonnet subagent, medium effort** (deduplication and money arithmetic). Index: `briefs/08-usage-foundation.md`. Depends on Phase 01 (accepted).

## Goal

The API stores usage observations idempotently by source event, rolls them up into `ExecutionUsage` with a cost estimated from catalog pricing, and stores subscription limit snapshots. Proven by the API tests below.

## Context

- `ExecutionUsage` (`apps/api/prisma/schema/delivery.prisma` ~680): one row per execution, with `inputTokens, cachedInputTokens, outputTokens, reasoningTokens, cacheWrites, cacheReads, requestCount, durationMs, reportedCost, reportedCurrency, calculatedCost, calculatedCurrency, metadata`. Writer: `upsertExecutionUsage(params)` (`delivery.repository.ts` ~1937), called from `delivery.execution-service.ts` ~120 when a client sends `usage`. That client path stays: it becomes one observation with `source: 'client-report'`.
- Pricing: `AiModelRoutePricing` (`apps/api/prisma/schema/ai-catalog.prisma` ~370): `modelKey, routeKey, providerKey?, serviceTier?, inputPerMillion, outputPerMillion, cachedInputPerMillion, cacheWritePerMillion, currency, effectiveFrom, effectiveTo?`, index `(modelKey, routeKey, effectiveFrom)`. Prisma `Decimal` fields. Nothing computes `calculatedCost` today.
- Catalog identity: `resolveCatalogModel(... recordObservation: false)`.
- Executions carry `harnessKey`, `modelKey`, `rawModelIdentifier`, `routeKey` and `runId`. Runs carry `projectId`.
- Id helper `generateId(entity)`; add the prefixes `usageObservation: 'usgobs_'` and `limitSnapshot: 'lmtsnap_'`.
- Delivery route middleware pair: `[requireInternalKey, requireModules('delivery')]`.
- Migration timestamp: `20261109170000_usage_ledger` (check that nothing later exists).

## Scope

You may change only: `delivery.prisma` (two new models, plus one field in `ExecutionUsage`), `apps/api/prisma/schema/tenant.prisma` (back-relations), the migration, `apps/api/src/platform/ids.ts`, `apps/api/src/modules/delivery/delivery.usage.ts` (new) and its tests, `delivery.execution-service.ts` (the existing `usage` write path, redirected through the ledger), `delivery.routes.ts` and `delivery.controller.ts` (two routes), `sdk/src/types.ts` (usage schemas), and `sdk/src/resources/delivery.ts` (two methods).

## Steps

1. **Models.**

```prisma
/// One usage reading for one Execution, deduplicated by its source event.
model UsageObservation {
  id                 String   @id
  tenantId           String   @map("tenant_id")
  executionId        String   @map("execution_id")
  runId              String?  @map("run_id")
  projectId          String?  @map("project_id")
  harnessKey         String?  @map("harness_key")
  modelKey           String?  @map("model_key")
  rawModel           String?  @map("raw_model")
  source             String
  sourceEventId      String   @map("source_event_id")
  sourceFingerprint  String?  @map("source_fingerprint")
  inputTokens        Int      @default(0) @map("input_tokens")
  cachedInputTokens  Int      @default(0) @map("cached_input_tokens")
  cacheWriteTokens   Int      @default(0) @map("cache_write_tokens")
  outputTokens       Int      @default(0) @map("output_tokens")
  reasoningTokens    Int      @default(0) @map("reasoning_tokens")
  reportedCost       Decimal? @map("reported_cost") @db.Decimal(18, 8)
  quality            String
  observedAt         BigInt   @map("observed_at")
  createdAt          BigInt   @map("created_at")

  tenant Tenant @relation(fields: [tenantId], references: [id], onDelete: Cascade)

  @@unique([tenantId, source, sourceEventId])
  @@index([tenantId, executionId])
  @@index([tenantId, projectId, observedAt])
  @@map("projects_usage_observations")
}

/// A subscription limit reading for one harness account on one host.
model AgentLimitSnapshot {
  id          String  @id
  tenantId    String  @map("tenant_id")
  hostId      String  @map("host_id")
  harnessKey  String  @map("harness_key")
  accountRef  String  @map("account_ref")
  windowKind  String  @map("window_kind")
  scopeModel  String? @map("scope_model")
  usedPercent Float   @map("used_percent")
  resetsAt    BigInt? @map("resets_at")
  observedAt  BigInt  @map("observed_at")

  tenant Tenant @relation(fields: [tenantId], references: [id], onDelete: Cascade)

  @@unique([tenantId, hostId, harnessKey, accountRef, windowKind, scopeModel])
  @@index([tenantId, harnessKey, observedAt])
  @@map("projects_agent_limit_snapshots")
}
```

   `ExecutionUsage` gains `pricingId String? @map("pricing_id")` (the `AiModelRoutePricing` row used). Unique indexes with a nullable column (`scopeModel`): in the SQL migration use `NULLS NOT DISTINCT` (PostgreSQL 15+). Check the server version used by the test container (`docker exec 876-projects-issues-test-postgres postgres --version`). If it is older, make `scopeModel` `String @default("")` instead and record it.
2. **Schemas (SDK)**:
   - `usageObservationInputSchema = z.strictObject({ source: z.enum(['history-scan', 'live-event', 'client-report']), sourceEventId: z.string().min(1).max(300), sourceFingerprint: z.string().max(300).optional(), harnessKey: z.string().max(100).optional(), rawModel: z.string().max(200).optional(), inputTokens: z.number().int().nonnegative(), cachedInputTokens: z.number().int().nonnegative().default(0), cacheWriteTokens: z.number().int().nonnegative().default(0), outputTokens: z.number().int().nonnegative(), reasoningTokens: z.number().int().nonnegative().default(0), reportedCost: z.number().nonnegative().optional(), quality: z.enum(['reported', 'derived', 'estimated', 'unavailable']), observedAt: z.number().int() })`
   - `limitSnapshotInputSchema = z.strictObject({ hostId, harnessKey, accountRef (a sha256 hex string, 64 characters), windowKind: z.enum(['session', 'weekly', 'weekly-model', 'monthly']), scopeModel: z.string().max(200).nullable(), usedPercent: z.number().min(0).max(100), resetsAt: z.number().int().nullable(), observedAt: z.number().int() })`
3. **Ingest** `recordUsage(organizationId, executionId, { observations: Input[] (≤ 2000) })`:
   1. Resolve the tenant and the Execution (`runId`, and `projectId` via the Run).
   2. Resolve the model once per distinct `rawModel` (`resolveCatalogModel`, `recordObservation: false`).
   3. Insert with `createMany({ skipDuplicates: true })`, so duplicates by `(tenantId, source, sourceEventId)` are ignored.
   4. Then recompute the rollup (step 4).
   5. Return `{ inserted, duplicates, rollup }`.
4. **Rollup** `recomputeExecutionUsage(tenantId, executionId)`:
   - Sum this Execution's observations with `quality` in `reported` or `estimated` (`derived` cumulative totals are excluded, so a parent-includes-children total never double-counts). `requestCount` = the number of observations.
   - `reportedCost` = the sum of non-null `reportedCost`, or null if none.
   - `calculatedCost` = the sum over models of the price at the observation time: `(input − cachedInput) × inputPerMillion + cachedInput × (cachedInputPerMillion ?? inputPerMillion) + cacheWrite × (cacheWritePerMillion ?? inputPerMillion) + output × outputPerMillion`, all ÷ 1,000,000.
     - Price row: `modelKey` = the observation's model key, `routeKey` = the Execution's `routeKey` (when null, the row with the latest `effectiveFrom` for that model whose route is the model provider's native route; if that is ambiguous, skip pricing for that model), `effectiveFrom ≤ observedAt < effectiveTo ?? ∞`.
     - Use `Prisma.Decimal` arithmetic, never JS floats.
     - `calculatedCurrency` = the row currency (USD). Mixed currencies → `calculatedCost` null.
     - `pricingId` = the row id when exactly one row was used, else null.
   - `metadata.byModel` = `{ [modelKey or rawModel]: { inputTokens, cachedInputTokens, cacheWriteTokens, outputTokens, reasoningTokens } }`.
   - `metadata.sources` = the distinct `sourceFingerprint` values.
   - Upsert `ExecutionUsage` (reuse or adapt `upsertExecutionUsage`). Never overwrite `reportedCost` with a calculated value.
5. **Client path**: in `delivery.execution-service.ts` where `usage` is written today (~120), convert the client usage into one observation `{ source: 'client-report', sourceEventId: \`client:${executionId}\`, quality: 'reported', … }` and call `recordUsage`. Use upsert semantics for this single event: delete the old client-report observation for the execution, then insert. This keeps one writer of `ExecutionUsage` (the rollup).
6. **Limits** `recordLimitSnapshots(organizationId, { snapshots: Input[] (≤ 50) })`: upsert each on its unique key.
7. **Routes**:
   - `POST /delivery/executions/:executionId/usage` → `recordUsage`;
   - `POST /delivery/limit-snapshots` → `recordLimitSnapshots`.

   SDK methods `delivery.usage.record(org, executionId, body)` and `delivery.usage.recordLimits(org, body)`.

## Tests to write

1. Posting the same observations twice inserts once (`duplicates` counted) and the rollup is unchanged.
2. A `derived` observation is excluded from sums.
3. Cost: a seeded price of 3/15 USD per million (input/output), cached input 0.3, an observation of 1,000,000 input (200,000 cached) and 100,000 output → `(800,000 × 3 + 200,000 × 0.3 + 100,000 × 15) / 1e6 = 3.96`. Assert an exact Decimal string.
4. No price → `calculatedCost` null. A reported cost is kept alongside the calculated one.
5. The client usage path produces one observation and stays idempotent on repeat.
6. Limit snapshot upsert replaces values for the same key.
7. A delivery-db integration test for the migration and the unique keys.

## Done when

- Generate exits 0. Observed.
- `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/delivery.usage.test.ts <execution-service usage tests>` passes. Observed.
- Delivery-db passes, or could not run here.

## Not in this brief

Readers (08b). Summary, MCP and budgets (08c).

## Report

`plans/preferences-and-planning-records/reports/08a-usage-ledger-api-report.md`. Worker block: `claude-code / claude2 / sonnet / medium`.
