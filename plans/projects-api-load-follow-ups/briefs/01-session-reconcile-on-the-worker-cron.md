# Session reconcile on the Worker cron

Issue: PROJ-1207. Branch: `perf/projects-api-load-follow-ups-01-reconcile-cron` from `perf/projects-api-load-follow-ups`. Report: `plans/projects-api-load-follow-ups/reports/01-session-reconcile-on-the-worker-cron.md`. Read `plan.md` and D01 first.

## Objective

Take the tenant reconcile off session reads and run it from the Worker cron, so reads stop paying for it.

## Current code

- `apps/api/src/modules/agent-sessions/agent-session.service.ts`: `retrieve()` (about line 1962) and `list()` (about line 2766) call `scheduleReconcile(ownerTenantId)`. `scheduleReconcile()` (about line 2757) runs `void keepAlive(reconcileTenantIfDue(tenantId))`. `reconcileTenantIfDue()` (about line 2721) has a 30 s in-memory throttle (`RECONCILE_INTERVAL_MS`, `lastReconcileAt`), runs `reconcileExpiredDelegateCommands`, then `reconcileSessions` under `pg_try_advisory_xact_lock`, then `checkpointEnded`.
- `apps/api/src/worker.ts`: `scheduled()` (about line 67) runs `syncAiCatalog(env)` and `closeExpiredHandoffs(env)`, each with `routeThroughHyperdrive(env)` and a dynamic import. The exported default wraps it with Sentry.
- `apps/api/wrangler.jsonc`: `"triggers": { "crons": ["0 * * * *"] }`.
- `apps/api/src/modules/code/code.reconcile-schedule.ts` has a different `scheduleReconcile`; leave it alone.
- Tests: `agent-session.service.test.ts` (about line 1818 onward) covers `reconcileTenantIfDue`.

## Requirements

1. Add `"* * * * *"` to the crons. In `scheduled(controller, …)`, branch on `controller.cron`: `"0 * * * *"` runs the two hourly jobs as today; `"* * * * *"` runs the reconcile job. Each job keeps its own `context.waitUntil` so one failure never stops another.
2. Add `reconcileOpenTenants()` in the agent-sessions module: one bounded query for the distinct tenant ids that have an execution with no `finishedAt` (read the Prisma schema in `apps/api/prisma/schema/delivery.prisma` for the column names), then `reconcileTenantIfDue(tenantId)` for each, one at a time, each failure logged by name and message and isolated.
3. Remove `scheduleReconcile()` from `retrieve()` and `list()` and delete the function if nothing else uses it. Keep the throttle and the advisory lock.
4. Check every other caller of `reconcileTenantIfDue` and keep the ones on writes.

## Behaviour table

| Situation | Before | After |
| --- | --- | --- |
| Session read or list | starts a reconcile in `waitUntil` when the isolate's throttle allows | no reconcile |
| Stale session | ended on a later read-triggered reconcile | ended by the cron within about a minute |
| Two cron runs overlap | n/a | the advisory lock lets one through |
| One tenant's reconcile throws | n/a | logged; other tenants still run |
| Hourly catalog sync and handoff expiry | every hour | every hour, not every minute |

## Tests

- Reads no longer call the reconcile (mock and assert).
- `scheduled()` with each cron string runs only its jobs.
- `reconcileOpenTenants()` with three tenants where one throws: the other two run, the error is logged.
- Existing reconcile tests still pass.

## Scope

`apps/api/src/modules/agent-sessions/**`, `apps/api/src/worker.ts`, `apps/api/wrangler.jsonc` (crons only).

## Constraints

- Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.
- No compatibility path; delete the read-time scheduling outright.
- No migrations. If the open-tenants query needs an index, say so in the report.
- Do not touch the single session read's body or the status view: PROJ-1206 changes them.

## Verification

In `apps/api`: `npx vitest run` on the touched and new test files, then `NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit`. Report each command with its result.

## Deliverables

Conventional commits on the phase branch, a pull request into `perf/projects-api-load-follow-ups`, and the report: Summary, Changes, Changed files, Verification table, Deviations, Known limitations, Follow-up actions.
