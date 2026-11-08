# Chunk 06a — ExecutionNotice model, producers, endpoints

Parent brief: `briefs/06-orchestrator-notifications.md` — implement **§A only**.
Depends on: Phase 05 committed.

Files you own: one additive migration + schema for `ExecutionNotice`, `apps/api/src/modules/delivery/**` and `apps/api/src/modules/agent-sessions/**` (producer calls inside the existing transition code), `apps/api/src/modules/delivery/delivery.runtime-service.ts`, notice contracts/resources in `sdk/src/**`, tests.
Not in this chunk: MCP, hooks, daemon.

Done when:

- Every kind in §A is produced in the service that performs the transition, deduplicated by `dedupeKey`; `summary` text follows `guidance/runtime-text.md` §5.
- Route notices go to the recipients §A names (cap 50).
- `GET …/notices?unseen=1&limit=20` and `POST …/notices/seen` work for the execution itself and the tenant user only.
- Tests: one notice per producer (dedupe), recipients for route notices, seen marking, auth.

Tests to run: touched API unit tests and a delivery-db test for persistence.
Report: `reports/06a-notices-api-report.md`
