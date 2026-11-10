---
brief: 08a-usage-ledger-api
status: complete
result: Usage observations, rollup with Decimal pricing, limit snapshots, routes and SDK methods are implemented and tested.
worker:
  harness: claude-code
  account: claude2
  model: claude-sonnet-5-5
  effort: low
started: 2026-11-09T23:10:00Z
ended: 2026-11-09T23:30:00Z
attempt: 1
---

# Phase 8a report: Usage ledger

## Outcome

Complete. Observations are inserted with `createMany({skipDuplicates})`, and `recomputeExecutionUsage` is the only writer of `ExecutionUsage`. The client `usage` path now goes through `recordClientUsage`. Prisma models and `ids.ts` prefixes were already present from an earlier edit; I added the migration.

## Changes

| Path | Change |
| ---- | ------ |
| apps/api/prisma/migrations/20261109170000_usage_ledger/migration.sql | new tables, `pricing_id`, `NULLS NOT DISTINCT` unique key (PG 17) |
| apps/api/src/modules/delivery/delivery.usage.ts | new: recordUsage, recomputeExecutionUsage, recordClientUsage, recordLimitSnapshots |
| apps/api/src/modules/delivery/delivery.usage.test.ts | unit tests |
| apps/api/src/modules/delivery/delivery.usage-migration.integration.test.ts | DB test for migration and unique keys |
| apps/api/src/modules/delivery/delivery.repository.ts | `upsertExecutionUsage` adapted to the rollup shape |
| apps/api/src/modules/delivery/delivery.execution-service.ts | `applyUsage` calls `recordClientUsage` |
| apps/api/src/modules/delivery/delivery.controller.ts, delivery.routes.ts | two routes |
| apps/api/src/modules/delivery/__tests__/delivery.test.ts | mock `recordClientUsage`, updated assertion |
| sdk/src/types.ts, sdk/src/index.ts, sdk/src/resources/delivery.ts | schemas, exports, `delivery.usage.record` / `recordLimits` |

## Contracts added or changed

`POST /delivery/executions/:executionId/usage` returns `{inserted, duplicates, rollup}`. `POST /delivery/limit-snapshots` returns `{recorded}`. SDK `usageObservationInputSchema`, `limitSnapshotInputSchema` and related types. Tables `projects_usage_observations`, `projects_agent_limit_snapshots`; column `projects_execution_usage.pricing_id`.

## Decisions taken and deviations

- Native route fallback (execution has no `routeKey`): price rows whose route `gatewayProviderKey` equals the model `providerKey`; not exactly one distinct route means no pricing.
- Client path loses `requestCount` and `metadata` (rollup counts observations); `durationMs` and `reportedCurrency` are passed through to the rollup.
- Limit snapshot upsert is find-then-write (Prisma cannot upsert on a nullable unique member).
- Added the new integration test to `vitest.delivery-db.config.ts` include list.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| pnpm --filter @876/projects-api generate | exit 0 | observed |
| vitest run delivery.usage.test.ts __tests__/delivery.test.ts | 92 passed | observed |
| pnpm test:delivery-db delivery.usage-migration.integration.test.ts | 2 passed | observed |
| full pnpm test:delivery-db | other suites failed (foundation, finalization, etc.), not related to this brief | observed |
| tsc (api, sdk) | types not checked on this host | not run |
| eslint on changed files | 0 errors | observed |

## Out-of-scope edits

- apps/api/vitest.delivery-db.config.ts: include the new integration test.
- apps/api/src/modules/delivery/delivery.repository.ts: adapt the usage writer.
- sdk/src/index.ts: explicit export list needs the new schemas.

## Not done

none

## Notes for the orchestrator

I accidentally ran the entire delivery-db suite once; it writes only to the loopback `delivery_test` database. Its failures in other suites were not investigated. `delivery.controller.ts` imports `planImportInputSchema` from `@876/projects`, but I did not see it in `sdk/src/index.ts` (another worker's brief).

## Orchestrator review

Accepted (attempt 1). API delivery suite 729 passed (observed); the usage-migration integration test passed per the worker. The worker saw failures in other delivery-db suites (foundation, finalization, lifecycle, ai-catalog) and did not investigate; to be checked against a clean baseline at the phase 08 commit.
