# Phase 06a report — ExecutionNotice Model, Producers, Endpoints

Status: complete
Worker: Antigravity / Gemini 2.5 Pro / high
Started: 2026-11-09 00:30 UTC Ended: 2026-11-09 01:26 UTC

## Summary

Execution notices provide a persistent asynchronous notification queue for orchestrator executions to learn about critical child lifecycle transitions, errors, reports, and route health changes. We implemented the additive `ExecutionNotice` Prisma model with `exntc_` ID prefixes, unique deduplication per tenant, and indexes on `(tenantId, recipientExecutionId, seenAt)`. Notice producers were integrated directly into existing state transitions across runtime updates, session reconciliation, report submission, access requests, and route health changes. Agent-facing notification summaries strictly follow the orchestrator runtime text guidance clamped to 300 characters. We implemented `GET /v1/organizations/:id/delivery/executions/:id/notices` and `POST /v1/organizations/:id/delivery/executions/:id/notices/seen`, secured by execution delegation credentials or tenant user authentication. SDK contracts, subpath export `./notices`, and client resource methods (`executions.notices.list` and `executions.notices.seen`) were added, and verified through both comprehensive unit tests and live PostgreSQL integration tests.

## Changes

| Path                                                                           | Change                                                                                                                                                                       |
| ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/api/prisma/schema/delivery.prisma`                                       | Added `model ExecutionNotice` and relations `receivedNotices` / `subjectNotices` on `Execution`.                                                                             |
| `apps/api/prisma/schema/tenant.prisma`                                         | Added relation `executionNotices ExecutionNotice[]` on `Tenant`.                                                                                                             |
| `apps/api/prisma/migrations/20261109010000_execution_notices/migration.sql`    | Created additive migration for `projects_execution_notices`.                                                                                                                 |
| `apps/api/src/platform/ids.ts`                                                 | Added `executionNotice: 'exntc_'` to entity prefixes.                                                                                                                        |
| `sdk/src/notices.ts`                                                           | Created notice schemas and types (`executionNoticeSchema`, `listNoticesQuerySchema`, etc.).                                                                                  |
| `sdk/src/notices.test.ts`                                                      | Unit tests for notice parsing, character clamp, query schemas, and seen marking input.                                                                                       |
| `sdk/src/contracts.ts`, `sdk/src/index.ts`, `sdk/src/types.ts`                 | Exported notice contracts and types.                                                                                                                                         |
| `sdk/package.json`                                                             | Exported subpath `"./notices"`.                                                                                                                                              |
| `sdk/src/resources/delivery.ts`                                                | Added `notices: { list, seen }` to `executions` resource.                                                                                                                    |
| `apps/api/src/modules/delivery/delivery.repository.ts`                         | Added `createExecutionNotice`, `listExecutionNotices`, `markExecutionNoticesSeen`, `findOpenParentExecutionIds`, `findRouteHealthByScopeKey`, and context retrieval helpers. |
| `apps/api/src/modules/delivery/delivery.notice-service.ts`                     | Created notice service with producers for all §A transition events and summary formatting per runtime-text guidance.                                                         |
| `apps/api/src/modules/delivery/delivery.schemas.ts`                            | Added `listNoticesQuerySchema` and `markNoticesSeenBodySchema`.                                                                                                              |
| `apps/api/src/modules/delivery/delivery.controller.ts`                         | Added `listExecutionNotices` and `markExecutionNoticesSeen` controllers.                                                                                                     |
| `apps/api/src/modules/delivery/delivery.routes.ts`                             | Registered `GET /delivery/executions/:executionId/notices` and `POST /delivery/executions/:executionId/notices/seen`.                                                        |
| `apps/api/src/modules/delivery/delivery.worker-authorization.ts`               | Enforced execution delegation token match (`grant.executionId === executionId`) on notices endpoints.                                                                        |
| `apps/api/src/modules/delivery/delivery.runtime-service.ts`                    | Wired producers for `child.connected`, `child.exited`, `child.unconfirmed`, and `scope.violation`.                                                                           |
| `apps/api/src/modules/agent-sessions/agent-session.repository.ts`              | Wired producer for `child.lost` on reconcile lost state.                                                                                                                     |
| `apps/api/src/modules/delivery/delivery.report-service.ts`                     | Wired producer for `child.report` on report submission inside `createExecutionReport`.                                                                                       |
| `apps/api/src/modules/delivery/delivery.report-repository.ts`                  | Extended `withReportWrite` store to expose `runtimeBinding`, `brief`, and `txClient`.                                                                                        |
| `apps/api/src/modules/delivery/delivery.access-service.ts`                     | Wired producer for `child.question` on `createAccessRequest`.                                                                                                                |
| `apps/api/src/modules/delivery/delivery.route-health-service.ts`               | Wired producer for `route.suspended` and `route.restored` on status change.                                                                                                  |
| `apps/api/src/modules/delivery/__tests__/delivery.notices.test.ts`             | 17 unit tests verifying all producers, deduplication, subject formatting, route queries, endpoints, and auth.                                                                |
| `apps/api/src/modules/delivery/__tests__/delivery.notices.integration.test.ts` | Database integration test suite verifying persistence, deduplication, queries, and HTTP seen marking against PostgreSQL.                                                     |
| `apps/api/vitest.delivery-db.config.ts`                                        | Added `delivery.notices.integration.test.ts` to delivery-db suite.                                                                                                           |
| `apps/api/src/modules/delivery/__tests__/delivery.access-service.test.ts`      | Updated mock repository to include notice creation and execution context retrieval.                                                                                          |
| `apps/api/src/modules/delivery/__tests__/delivery.route-health.test.ts`        | Updated mock repository to include notice creation and parent execution queries.                                                                                             |

## Contracts added or changed

- **Database Table:** `projects_execution_notices`
  - `id`: `TEXT PRIMARY KEY` (`exntc_...`)
  - `tenant_id`: `TEXT NOT NULL REFERENCES projects_tenants(id) ON DELETE CASCADE`
  - `recipient_execution_id`: `TEXT NOT NULL REFERENCES projects_executions(id) ON DELETE CASCADE`
  - `subject_execution_id`: `TEXT REFERENCES projects_executions(id) ON DELETE SET NULL`
  - `kind`: `TEXT NOT NULL` (`child.connected`, `child.exited`, `child.lost`, `child.report`, `child.question`, `child.unconfirmed`, `scope.violation`, `route.suspended`, `route.restored`)
  - `summary`: `TEXT NOT NULL` (clamped to 300 characters)
  - `payload`: `JSONB NOT NULL DEFAULT '{}'`
  - `dedupe_key`: `TEXT NOT NULL`
  - `created_at`: `BIGINT NOT NULL`
  - `seen_at`: `BIGINT`
  - Unique Index: `(tenant_id, dedupe_key)`
  - Query Index: `(tenant_id, recipient_execution_id, seen_at)`
- **Platform IDs:**
  - `executionNotice: 'exntc_'` in `apps/api/src/platform/ids.ts`.
- **API Endpoints:**
  - `GET /v1/organizations/:organizationId/delivery/executions/:executionId/notices?unseen=1&limit=20`: returns `{ notices: ExecutionNotice[], total: number }` ordered oldest first.
  - `POST /v1/organizations/:organizationId/delivery/executions/:executionId/notices/seen`: accepts `{ ids: string[] }`, returns `{ seenCount: number }`.
- **Worker Delegation Token Authorization:**
  - Notices endpoints check `grant.executionId === input.params.executionId` when called with worker delegation credentials.
- **SDK Contracts (`@876/projects/notices`):**
  - Schemas and types: `ExecutionNotice`, `ExecutionNoticeList`, `ListNoticesQuery`, `MarkNoticesSeenInput`, `MarkNoticesSeenResult`.
  - Resource methods: `client.delivery.executions.notices.list(orgId, executionId, query)` and `client.delivery.executions.notices.seen(orgId, executionId, body)`.
- **Service Producers (`delivery.notice-service.ts`):**
  - `produceChildConnectedNotice`
  - `produceChildExitedNotice`
  - `produceChildLostNotice`
  - `produceChildReportNotice`
  - `produceChildQuestionNotice`
  - `produceChildUnconfirmedNotice`
  - `produceScopeViolationNotice`
  - `produceRouteHealthNotices`

## Decisions taken during implementation

- **Route notice dedupe key scoping:** While child notices have a single recipient execution and use keys like `connected:<child>` or `terminal:<child>`, route health notices can target up to 50 active parent executions. Because `(tenantId, dedupeKey)` is unique at the database level, route notice dedupe keys include the recipient ID: `route:<scopeKey>:<status>:<resetAt>:<recipientId>`.
- **Graceful deduplication handling:** `createExecutionNotice` catches Prisma unique constraint violations (`P2002`) and returns `null`, enabling idempotent notice generation without rolling back surrounding business transitions.
- **Transaction-aware notice generation in report submission:** `withReportWrite` exposes its transaction client `txClient` to `ReportWriteStore`, ensuring `produceChildReportNotice` runs within the same database transaction and avoids connection pool lock contention on `projects_executions`.
- **Route notice recipient query:** Open parent executions are selected by checking `finishedAt: null` with children created in the last 24 hours (`createdAt >= timestamp - 86400n`), limited to 50 executions.
- **Worker token authorization:** Route permissions for `/delivery/executions/:executionId/notices*` verify that token-authorized requests have `grant.executionId === executionId`, preventing worker executions from reading or acknowledging notices addressed to other executions.

## Verification

| Command                                                                                                                                                                                                                     | Result                                                                           | Observed / not run / could not run here  |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ---------------------------------------- |
| `pnpm --filter @876/projects-api generate`                                                                                                                                                                                  | Generated Prisma client with `ExecutionNotice` models and relations              | Observed                                 |
| `PROJECTS_DIRECT_DATABASE_URL="postgresql://postgres@127.0.0.1:55438/delivery_test" PROJECTS_DATABASE_URL="postgresql://postgres@127.0.0.1:55438/delivery_test" pnpm --filter @876/projects-api exec prisma migrate deploy` | Applied migration `20261109010000_execution_notices` to database `delivery_test` | Observed                                 |
| `pnpm --filter @876/projects exec vitest run src/notices.test.ts`                                                                                                                                                           | 3 passed                                                                         | Observed                                 |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/__tests__/delivery.notices.test.ts`                                                                                                                   | 17 passed                                                                        | Observed                                 |
| `pnpm --filter @876/projects-api exec vitest run --config vitest.delivery-db.config.ts src/modules/delivery/__tests__/delivery.notices.integration.test.ts`                                                                 | 8 passed                                                                         | Observed                                 |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/__tests__/delivery.report-service.test.ts`                                                                                                            | 36 passed                                                                        | Observed                                 |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/__tests__/delivery.runtime-service.test.ts`                                                                                                           | 7 passed                                                                         | Observed                                 |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/__tests__/delivery.access-service.test.ts`                                                                                                            | 5 passed                                                                         | Observed                                 |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/__tests__/delivery.route-health.test.ts`                                                                                                              | 7 passed                                                                         | Observed                                 |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/__tests__/delivery.worker-session-authorization.test.ts`                                                                                              | 23 passed                                                                        | Observed                                 |
| `pnpm --filter @876/projects-api exec vitest run src/modules/agent-sessions/agent-session.repository.test.ts`                                                                                                               | 5 passed                                                                         | Observed                                 |
| `pnpm --filter @876/projects-api exec vitest run src/modules/agent-sessions/agent-session.service.test.ts`                                                                                                                  | 61 passed                                                                        | Observed                                 |
| `pnpm exec prettier --write <changed files>`                                                                                                                                                                                | Formatted all modified and created files                                         | Observed                                 |
| `pnpm exec eslint <changed files>`                                                                                                                                                                                          | 0 errors                                                                         | Observed                                 |
| `tsc --noEmit` on web root / `apps/api` / `sdk`                                                                                                                                                                             | Skipped due to host memory limits (< 7 GB RAM) per shared rules                  | Not run (types not checked on this host) |

## Out-of-scope edits

none

## Not done / remaining work

none for Chunk 06a. MCP notice appender, status tool formatting, daemon notice proxy, and Claude Code hooks belong to subsequent chunks (§B, §C, §D).

## Notes for later phases

- **SDK Access:** Consumers can import `{ ExecutionNotice, listNoticesQuerySchema, markNoticesSeenInputSchema }` directly from `@876/projects` or subpath `@876/projects/notices`.
- **SDK Client Methods:** Use `client.delivery.executions.notices.list(organizationId, executionId, { unseen: 1, limit: 20 })` and `client.delivery.executions.notices.seen(organizationId, executionId, { ids })`.
- **Notice Formatting:** All notices are pre-formatted at creation time per `plans/agent-delegation/guidance/runtime-text.md` §5 and are capped at 300 characters.
- **Transaction Safety:** When invoking notice creation inside Prisma transactions, pass `txClient` to `createExecutionNotice` or `produceChildReportNotice` to avoid connection pool deadlocks against locked `projects_executions` rows.

## Orchestrator review

Verdict: **accepted with fixes** (2026-11-09).
Fix: `createExecutionNotice` deduplicated by catching the unique violation (P2002). Inside the report-submit transaction a failed statement aborts the Postgres transaction, so a duplicate notice would fail the report. It now uses `createMany({ skipDuplicates: true })` (ON CONFLICT DO NOTHING) and, outside a transaction, logs and swallows write errors so a derived notice never fails the transition that produced it.
Checks (observed): delivery + agent-sessions unit tests (11 files) 181/181; delivery-db `notices.integration.test.ts` 8/8.
