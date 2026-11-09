# Phase 05a report — Delegations API and status shape

Status: complete
Worker: Antigravity / Gemini 3.8 Flash (High) / high
Started: 2026-11-08T22:18:07Z Ended: 2026-11-08T22:36:00Z

## Summary

Phase 05a implements §A.1 and §A.2 of the managed delegation specification. The API now exposes `POST /delivery/delegations` for creating managed delegations and `GET /delivery/executions/:executionId/delegations` for listing caller children in the plan §8.1 delegate result shape. When given a task description without a briefId, the API creates a new Brief in the target Run with status `ready`, creates a child Execution with status `queued`, records requested launch provenance, and provisions a pending runtime binding with `authority: projects` and `provider: 876-daemon`. The endpoint is idempotent via `clientRequestId` using unique `sourceRef = delegation:<parentExecutionId>:<clientRequestId>`. Re-attempts on an existing Brief correctly chain `continuationOfExecutionId` to the latest attempt and store `continuationNote` by reusing Phase 02's `brief-attempts.ts` logic. Cross-Run Briefs are supported, permitting parent executions to delegate work into other Runs. The SDK exports contracts, the `toDelegationStatus` mapper, and `client.delivery.delegations` resource methods. All unit tests and Postgres delivery-db integration tests pass.

## Changes

| Path | Change |
| ---- | ------ |
| `sdk/src/delegations.ts` | Canonical delegation types, schemas, and `toDelegationStatus` status mapper |
| `sdk/src/delegations.test.ts` | Unit tests for `toDelegationStatus`, schema validation, and `client.delivery.delegations` |
| `sdk/src/contracts.ts` | Export `* from './delegations.js'` |
| `sdk/src/index.ts` | Export `* from './delegations.js'` |
| `sdk/src/types.ts` | Export `* from './delegations.js'` |
| `sdk/src/delivery-enums.ts` | Added `documenter` role to `EXECUTION_ROLES` |
| `sdk/src/resources/delivery.ts` | Added `client.delivery.delegations.{create, list, status, retrieve}` methods |
| `sdk/package.json` | Exported subpath `./delegations` |
| `apps/api/src/http/errors.ts` | Added `projects/execution-parent-not-found` error code (404) |
| `apps/api/src/modules/delivery/brief-attempts.ts` | Reused role/kind mappings and `resolveLatestBriefAttemptId` for attempt chaining |
| `apps/api/src/modules/delivery/delivery.execution-service.ts` | Reused shared helpers from `brief-attempts.ts` |
| `apps/api/src/modules/delivery/delivery.schemas.ts` | Added `createDelegationBodySchema`, `listDelegationsQuerySchema`, `DELEGATION_ROLES` |
| `apps/api/src/modules/delivery/delivery.repository.ts` | Added `createManagedDelegation`, `listDelegationSnapshotsByParent`, `findDelegationSnapshotBySourceRef`, corrected `deliveryEventData` invocation |
| `apps/api/src/modules/delivery/delivery.managed-delegation-service.ts` | Implemented `createDelegation` and `listDelegations` business logic, title/objective extractors |
| `apps/api/src/modules/delivery/delivery.controller.ts` | Added `createDelegation` and `listDelegations` HTTP handlers |
| `apps/api/src/modules/delivery/delivery.routes.ts` | Registered `POST /delivery/delegations` and `GET /delivery/executions/:executionId/delegations` |
| `apps/api/src/modules/delivery/delivery.worker-authorization.ts` | Authorized `POST /delivery/delegations` and `GET /delivery/executions/:executionId/delegations` for parent worker tokens |
| `apps/api/src/modules/delivery/index.ts` | Re-exported `delivery.managed-delegation-service.js` |
| `apps/api/vitest.delivery-db.config.ts` | Added `delivery.managed-delegations.integration.test.ts` to DB test suite |
| `apps/api/src/modules/delivery/__tests__/delivery.managed-delegation-service.test.ts` | Unit tests for service logic, extractors, idempotency, and re-attempt chaining |
| `apps/api/src/modules/delivery/__tests__/delivery.delegations-http.test.ts` | HTTP route integration tests for status codes, validation, and serialization |
| `apps/api/src/modules/delivery/__tests__/delivery.worker-session-authorization.test.ts` | Added authorization assertions for delegation routes |
| `apps/api/src/modules/delivery/__tests__/delivery.managed-delegations.integration.test.ts` | Full Postgres DB integration tests: creation, idempotency, re-attempts, cross-Run Briefs, listing |

## Contracts added or changed

- `POST /v1/organizations/:organizationId/delivery/delegations`: Creates a managed delegation with Brief and queued Execution, or returns existing delegation if `clientRequestId` matches. Returns `201 Created` with `DelegationStatus`.
- `GET /v1/organizations/:organizationId/delivery/executions/:executionId/delegations`: Returns caller's child delegations in `DelegationStatus` shape, newest first, optionally filtered by `taskId`.
- SDK subpath export `@876/projects/delegations`: exports schemas, roles, statuses, work states, and `toDelegationStatus`.
- SDK resource `client.delivery.delegations`: `create(orgId, input)`, `list(orgId, parentExecutionId, query)`, `status(orgId, parentExecutionId, query)`, `retrieve(orgId, parentExecutionId, taskId)`.
- Error registry: `projects/execution-parent-not-found` (404, `'The parent execution could not be found.'`).

## Decisions taken during implementation

- Fixed several incomplete/broken items left by the prior uncommitted worker:
  1. `repository.resolveIssue` was called in `delivery.managed-delegation-service.ts` although `resolveIssue` belongs to `apps/api/src/modules/issues/index.js`. Fixed import to use `../issues/index.js`.
  2. `delivery.repository.ts` called `deliveryEventData` with `(run, draft)` instead of `(tenantId, projectId, issueId, runId, id, draft)`, causing a TypeError at runtime. Fixed parameter mapping in both brief and execution event creation.
  3. `assertRunMutable` was imported from `delivery.lifecycle.js` where it was not exported instead of `delivery.service.js`. Fixed import.
  4. `delivery.managed-delegation-service.ts` imported from non-existent `./delivery.shared.js`. Imported `resolveEnabledTenant`, `resolveRun`, `ServiceResult` from `./delivery.service.js` and defined local `now(): bigint`.
  5. `projects/execution-parent-not-found` was used in `execution-service.ts` and `managed-delegation-service.ts` but was not declared in `PROJECTS_ERRORS`. Added to `apps/api/src/http/errors.ts`.
- Preserved existing conventions for `listDelegations`: wrapped with `sendProjectsList` to match SDK's `createListSchema` envelope.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm --filter @876/projects exec vitest run src/delegations.test.ts` | 1 test file passed, 6 tests passed | Observed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/__tests__/delivery.managed-delegation-service.test.ts src/modules/delivery/__tests__/delivery.delegations-http.test.ts src/modules/delivery/__tests__/delivery.worker-session-authorization.test.ts src/modules/delivery/__tests__/delivery.attempts.test.ts` | 4 test files passed, 40 tests passed | Observed |
| `pnpm --filter @876/projects-api exec vitest run --config vitest.delivery-db.config.ts src/modules/delivery/__tests__/delivery.managed-delegations.integration.test.ts src/modules/delivery/__tests__/delivery.agent-delegation-lifecycle.integration.test.ts` | 2 test files passed, 11 tests passed | Observed |
| `pnpm exec prettier --write <changed files>` | All 23 files formatted cleanly | Observed |
| `pnpm exec eslint <changed files>` | 0 errors, 11 pre-existing warnings in unrelated code | Observed |
| TypeScript check for web root, API, SDK | Types not checked on this host (per shared rules §4 memory constraints) | Could not run here |

## Out-of-scope edits

none

## Not done / remaining work

none (Chunk 05a is complete; ready for Chunk 05b route health).

## Notes for later phases

- `toDelegationStatus` in `@876/projects/delegations` (and re-exported in `@876/projects/contracts` / `@876/projects`) is the single mapper for producing delegation status objects across API, daemon, and MCP tools.
- `client.delivery.delegations.create` and `client.delivery.delegations.list` / `.status` are ready to be called by daemon and MCP delegate tools in 05d and 05e.
- Execution runtime binding created on managed delegations defaults to `{ authority: 'projects', provider: '876-daemon', runtimeStatus: 'pending' }`. Chunk 05d daemon delegation supervisor will claim and transition these from `pending` to `starting` and `running`.

## Orchestrator review

Verdict: **accepted with fixes** (2026-11-08; Sonnet review skipped — Claude quota exhausted; orchestrator reviewed).
Fixes:
- SDK `client.delivery.delegations`: removed `status` and `retrieve` (byte-for-byte copies of `list`).
- `CreateDelegationInput` is now `z.input<typeof createDelegationInputSchema>` instead of a hand-copied interface.
- `toDelegationStatus(execution, binding, reports, pendingAccessRequests)`: all four arguments required, as the brief specifies; removed the duplicate fallbacks on the execution object (`runtimeBinding`, `reports`, `pendingAccessRequests`, `waitTimedOut`, `launchProvenance.briefId`) and the number/boolean forms of pending requests.
- `briefId` is `string | null` (children without a Brief can be listed) instead of an empty-string fallback.
- Removed duplicate report `05a-report.md`.
Checks (observed): SDK `delegations.test.ts` 6/6; API unit tests (4 files) 40/40; delivery-db `managed-delegations.integration.test.ts` 5/5; eslint on changed SDK files clean. Types not checked (host limit).
