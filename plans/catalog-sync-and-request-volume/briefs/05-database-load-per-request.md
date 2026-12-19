# Projects API database load per request

Issue: PROJ-990 (urgent). Report: `plans/catalog-sync-and-request-volume/reports/05-database-load-per-request.md`.

## Incident (2026-12-19, Cloudflare data)

- `876-projects-api` requests/h: ~1,700 until 14:00 UTC, 4,343 at 15:00, 5,613 at 16:00.
- Hyperdrive (`876-projects-db`, origin limit 25, now 28) queries/h: ~36,000 normally (about 21 queries per request), 86,465 at 16:00 with 762 `pool_capacity_overloaded`; average connection wait went from 0 to 30 ms.
- From 16:25 to about 17:05 almost every DB-backed request waited 15 s and failed: Prisma `58000 Timed out while waiting for an open slot in the pool`, plus `Transaction API error: Unable to start a transaction in the given time`. Postgres meanwhile had 10 of 60 connections, idle. Recycling the Hyperdrive pool fixed it.
- Hot routes in that window (wall about 12–13 s each, i.e. waiting): `POST …/delivery/executions/:id/runtime-update`, `GET …/delivery/agent-sessions/:id`, `POST …/delivery/machines/:m/heartbeat`, `POST …/agent-sessions/:id/update`, `POST …/execution-requests/claim`, `GET /agent-configuration`, `POST /service-tokens`, `POST …/ai-catalog/resolve`, `POST …/guidance/resolve`.

## Do

1. **Measure queries per route.** Add a test helper (or use Prisma query events in tests) that counts queries for each hot route above with realistic fixtures. Put the before numbers in the report.
2. **Cut queries.** Remove N+1 loops, repeated lookups of the same org/module/execution/enrollment in one request (memoise per request), and reads that can come from data already loaded. Common per-request lookups (organization modules and entitlements, machine enrollment, execution by id) get a short shared cache (Workers Cache API, at most 60 s, tenant-scoped keys, invalidated on write) where correctness allows. Target: hot routes at most 5 queries each.
3. **Never hold a connection while waiting on something else.** Find every interactive `$transaction` and every code path that awaits network calls (Core/876 API, service tokens, external fetch) while a transaction or a checked-out connection is open; move the network calls outside. Keep transactions short; set `maxWait`/`timeout` consistently.
4. **Fail fast under pressure.** When the pool is saturated, return 503 with `Retry-After` quickly instead of holding the request 15–30 s; make the CLI/daemon honour `Retry-After` with jittered backoff (no tight retries that amplify load). Liveness writes (heartbeats, runtime updates, session updates) are idempotent and coalesce: skip the write when nothing changed within the window.
5. **Hyperdrive and Prisma settings.** Check the adapter config used in `apps/api` on Workers: connections are released at the end of each request; no per-request pool growth.
6. Log one structured line when a DB acquire waits more than 1 s, so pool pressure shows in Cloudflare logs.

## Scope

`apps/api/src/**`; `cli/src/**` only for Retry-After and backoff handling. Phase 2 (PROJ-987) also edits CLI polling and some of these endpoints and starts after this phase; do not do Phase 2's work.

## Verify

Query-count tests for each hot route (before/after in the report), tests proving no network call happens inside a transaction (mock the clients and assert), a 503 + Retry-After test, a CLI backoff test. API package tests and `tsc --noEmit`.

## Rules

Read `AGENTS.md`. Do not commit, push, deploy, run migrations or write to any database. No run logs or scratch files.
