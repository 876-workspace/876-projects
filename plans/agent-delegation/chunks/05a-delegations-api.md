# Chunk 05a — Delegations API and status shape

Parent brief: `briefs/05-managed-delegation-and-routing.md` — implement **§A.1 and §A.2 only**, plus the SDK contracts and resource methods they need.
Depends on: Phases 01–04 committed.

Files you own: `apps/api/src/modules/delivery/**` (new delegation service/controller/route/schemas), `apps/api/src/http/errors.ts` (only codes this chunk needs), `sdk/src/**` delegation contracts and `client.delivery.delegations`, tests next to them, delivery-db integration test (new file, add to `apps/api/vitest.delivery-db.config.ts`).
Not in this chunk: route health, routing policy, daemon, MCP tools, CLI.

Done when:

- `POST /delivery/delegations` creates a Brief from `task` (or reuses `briefId`), creates the queued child Execution with provenance and a pending runtime binding (`authority: projects`, `provider: 876-daemon`), and is idempotent by `clientRequestId` (`sourceRef = delegation:<parent>:<clientRequestId>`).
- Re-attempt on an existing Brief chains `continuationOfExecutionId` and stores `continuationNote` (reuse Phase 02's attempt logic; do not copy it).
- One mapper `toDelegationStatus(...)` produces the plan §8.1 result shape; the status endpoint lists the caller's children with it.
- Tests: unit tests for the service and mapper; DB integration test for create, idempotency, re-attempt, cross-Run Brief.

Tests to run: the new/changed API unit tests, the new delivery-db test (`pnpm --filter @876/projects-api exec vitest run --config vitest.delivery-db.config.ts <file>`), SDK tests you touched.
Report: `reports/05a-delegations-api-report.md`
