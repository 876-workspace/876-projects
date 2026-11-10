---
brief: 09a-attribution-api
status: complete
result: Added executionId to RepositoryChange schema with migration, remote URL normalization, repository resolution, execution change and commit recording, attribution query service, routes, and SDK methods.
worker:
  harness: agy
  account: agy2
  model: gemini-3.8-flash-high
  effort: high
started: 2026-11-09T21:23:22Z
ended: 2026-11-09T21:44:00Z
attempt: 1
---

# Phase 9a report: Attribution API (execution changes, commits, attribution read)

## Outcome

Complete. The API now records which files each agent Execution changed and which files each commit touched, associating commits with relevant Executions on the same Run. Schema migration `20261109150000_repository_change_execution` adds `executionId` and an index on `(tenantId, executionId)` to `RepositoryChange`. Services support remote URL normalization, fallback repository resolution, recording diffs (idempotent, capped at 2000 paths), recording commits (idempotent), and querying attribution by file path or by execution ID. Delivery routes and typed SDK methods for `delivery.attribution` have been added and verified by unit and database integration tests.

## Changes

| Path | Change |
| ---- | ------ |
| `apps/api/prisma/schema/software.prisma` | Added `executionId String? @map("execution_id")` and `@@index([tenantId, executionId])` to `RepositoryChange`. |
| `apps/api/prisma/migrations/20261109150000_repository_change_execution/migration.sql` | Migration to add `execution_id` column and index on `(tenant_id, execution_id)`. |
| `apps/api/src/modules/software/software.repository.ts` | Added `replaceRepositoryChangePaths` helper. |
| `apps/api/src/modules/software/software.service.ts` | Exported `findTransactionRepositoryChange`, `confirmRepositoryChangeObservation`, `createRepositoryChangeWithPaths`, and `replaceRepositoryChangePaths`. |
| `apps/api/src/modules/software/index.ts` | Re-exported transaction and repository change functions for use by delivery attribution. |
| `apps/api/src/modules/delivery/delivery.attribution.ts` | Implemented `normalizeRemoteUrl`, `resolveChangeRepository`, `recordExecutionChange`, `recordCommit`, and `getAttribution` with schemas. |
| `apps/api/src/modules/delivery/delivery.controller.ts` | Added HTTP controllers `recordExecutionChange`, `recordCommit`, and `getAttribution`. |
| `apps/api/src/modules/delivery/delivery.routes.ts` | Registered routes `POST /delivery/executions/:executionId/changes`, `POST /delivery/runs/:runId/commits`, and `GET /delivery/attribution`. |
| `apps/api/src/modules/delivery/delivery.attribution.test.ts` | Unit tests for URL normalization, execution change recording, commit recording, path attribution, and execution attribution. |
| `apps/api/src/modules/delivery/delivery.attribution-migration.integration.test.ts` | Database integration test for the migration column and index. |
| `apps/api/vitest.delivery-db.config.ts` | Added `delivery.attribution-migration.integration.test.ts` to delivery-db include list. |
| `sdk/src/types.ts` | Added `executionChangeResultSchema`, `commitRecordSchema`, `attributionSchema` and supporting identity/item types. |
| `sdk/src/resources/delivery.ts` | Added `delivery.attribution` resource methods `recordExecutionChange`, `recordCommit`, and `get`. |
| `sdk/src/resources/delivery-attribution.test.ts` | Unit tests for SDK attribution resource methods. |

## Contracts added or changed

- Endpoints:
  - `POST /delivery/executions/:executionId/changes`
  - `POST /delivery/runs/:runId/commits`
  - `GET /delivery/attribution`
- SDK types / schemas:
  - `executionChangeResultSchema`, `ExecutionChangeResult`
  - `commitRecordSchema`, `CommitRecord`
  - `attributionSchema`, `Attribution`
  - `RecordExecutionChangeInput`, `RecordCommitInput`, `GetAttributionQuery`
- DB schema:
  - Table `projects_repository_changes`: column `execution_id` (TEXT, nullable)
  - Index `projects_repository_changes_tenant_id_execution_id_idx` on `(tenant_id, execution_id)`

## Decisions taken and deviations

- In `delivery.attribution-migration.integration.test.ts`, the test was added as a standalone integration test and included in `vitest.delivery-db.config.ts` as permitted by the brief ("extend an existing delivery-db file or add one, matching the config include pattern").
- For `recordCommit`, if repository resolution yields null, the service returns `projects/repository-not-found` so client callers can surface the cause as specified in runtime text.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm --filter @876/projects-api generate` | Generated Prisma Client (7.9.1) successfully (exit 0) | Observed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/delivery.attribution.test.ts src/modules/software` | 6 passed, 2 skipped, 36 tests passed (exit 0) | Observed |
| `pnpm --filter @876/projects-api exec vitest run --config vitest.delivery-db.config.ts src/modules/delivery/delivery.attribution-migration.integration.test.ts` | 1 passed, 3 tests passed (exit 0) | Observed |
| `pnpm --filter @876/projects exec vitest run src/resources/delivery-attribution.test.ts` | 1 passed, 4 tests passed (exit 0) | Observed |
| `cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit` | Exit 0 | Observed |
| `pnpm exec eslint apps/api/src/modules/software/software.repository.ts apps/api/src/modules/software/software.service.ts apps/api/src/modules/software/index.ts apps/api/src/modules/delivery/delivery.attribution.ts apps/api/src/modules/delivery/delivery.controller.ts apps/api/src/modules/delivery/delivery.routes.ts apps/api/src/modules/delivery/delivery.attribution.test.ts apps/api/src/modules/delivery/delivery.attribution-migration.integration.test.ts apps/api/vitest.delivery-db.config.ts sdk/src/types.ts sdk/src/resources/delivery.ts sdk/src/resources/delivery-attribution.test.ts` | Exit 0 (0 errors) | Observed |

## Out-of-scope edits

none

## Not done

none

## Notes for the orchestrator

- `delivery.attribution.recordExecutionChange` returns `{ data: { recorded: true, changeId }, error: null }` (HTTP 201) when repository resolves and change is recorded, or `{ data: { recorded: false }, error: null }` (HTTP 200) when no repository resolves.
- `delivery.attribution.recordCommit` creates a change with `source: 'commit'` and `sourceRef: commit:${repositoryId}:${sha}`, or confirms existing observation if previously recorded.
- In `getAttribution`, path queries return `{ items: [...] }` newest first, execution items populate `commits` for commits matching touched path on the same Run with `observedAt >= executionChange.observedAt`. Execution queries return `{ execution, brief, run, change, truncated, paths, commits }`.

## Orchestrator review (attempt 1)

Verdict: accepted
### Findings
none. Migration is additive (nullable column + index); import path in `delivery.attribution.ts` is correct (`../../db/index.js`).
Checks: `vitest run src/modules/software src/modules/delivery/delivery.attribution.test.ts` (api) — 36 passed, 5 skipped — observed; delivery-db `delivery.attribution-migration.integration.test.ts` against loopback `delivery_test` — 3 passed — observed; `vitest run src/resources/delivery-attribution.test.ts` (sdk) — 4 passed — observed; types — not checked on this host
