# Machine-scoped daemon orphan check

Issue: PROJ-1078. Report: `plans/workers-cpu-reduction/reports/01-daemon-orphan-check.md`. Work in `/root/wt/workers-cpu-projects` (876-projects, branch `fix/workers-cpu-reduction`) on powerhouse. Do not commit.

## Current code

- `cli/src/daemon/engine.ts`: default timing `orphanReconcileMs: 60_000` (~line 237). `start()` runs `reconcileOrphanedSessions()` once (~line 1103); `scan()` runs it again whenever `now - lastOrphanReconcileAt >= orphanReconcileMs` (~line 3278).
- `reconcileOrphanedSessions()` (~line 1111) calls `api().liveSessions()`, flattens the tree (roots + children), then for each session keeps those with no `endedAt`, `state !== 'ended'`, `runtime.machineId === this.options.machineId`, provider not `t3`/`rex`, not tracked locally (`byExecution`), and checks the pid/pidStartTime.
- `cli/src/daemon/api.ts` `liveSessions()` (~line 580) → `GET /delivery/agent-sessions?state=live&limit=200`. It is also used by `commands.ts` `resolveParentSessionValue` → `lookupNativeRef` (leave that caller alone).
- Server: `apps/api/src/modules/agent-sessions/agent-session.service.ts` `list()` loads up to `SESSION_LIST_LIMIT` (2,000) rows with `sessionInclude`, builds `treeWithReports`, filters in JS and calls `scheduleReconcile`. Measured 530–690 ms CPU per call.
- Data: `ExecutionRuntimeBinding` (`apps/api/prisma/schema/delivery.prisma` ~line 666) has `machineId`, `pid`, `pidStartTime`, `runtimeStatus`, `runtimeUpdatedAt`, `metadata`, and `@@index([tenantId, machineId])`. Machine routes live in `apps/api/src/modules/delivery/delivery.routes.ts` (`/delivery/machines/:machineId/...`, controller `delivery.machine-controller.ts`).

## Target

1. **Server:** `GET /v1/organizations/:org/delivery/machines/:machineId/open-sessions`, authorized exactly like `POST /delivery/machines/:machineId/heartbeat` (same machine credential check; reuse its guard). One query: executions in the tenant that are session executions (`sessionExecution` filter), not finished (`finishedAt: null`, `sessionOutcome: null`, status not terminal/cancelled — reuse the conditions in `findOpenByNativeRef`), with a runtime binding whose `machineId` equals the param. `select` only: execution `id`, `status`, `startedAt`, and binding `provider`/`authority` (whatever field holds `t3`/`rex` today — check how `session.runtime.provider` is mapped in `agent-session.mapper.ts`), `pid`, `pidStartTime`, `runtimeUpdatedAt`, `metadata.pidStartTime` if the mapper reads it from metadata. `take: 500`. No tree, no reports, no `scheduleReconcile`, no usage pruning. Response `{ data: [{ id, provider, pid, pidStartTime, updatedAt }] }` (ISO or unix as the existing session runtime uses). Add a Zod schema in the SDK and a method on the SDK delivery/machines resource.
2. **Daemon:** `DaemonApi.openSessionsOnMachine()` calling the new endpoint; `reconcileOrphanedSessions()` uses it instead of `liveSessions()` and drops the tree walk. Same skip and pid rules. `orphanReconcileMs` default `10 * 60_000`. Keep the run at daemon start.
3. Remove anything that only existed for the old orphan path (e.g. tree flattening helpers used nowhere else). No compatibility paths.

## Behaviour

| Case | Result |
| --- | --- |
| Open session on this machine, pid gone, not tracked locally | reconciled as today |
| Session on another machine | never returned by the server |
| `t3` / `rex` provider | skipped as today |
| Endpoint error / offline | reconcile skipped, retried next interval |
| Idle daemon for 1 hour | ≤ 7 orphan-check requests (start + 6) |

## Tests

- API: route returns only open sessions for that machine, ignores other machines/tenants/finished sessions, rejects a caller the heartbeat route rejects. Follow the existing machine-controller tests.
- CLI: engine test that reconcile uses `openSessionsOnMachine` and runs at start then every 10 min (fake timers); existing orphan reconcile tests updated to the new API.
- SDK: schema/method test if the resource has tests.

## Checks

`npx tsc --noEmit -p apps/api`, `-p cli`, `-p sdk`; vitest for the touched test files only. Report exact results.

## Rules

Read `AGENTS.md`. Do not commit, push, deploy, run migrations or write to any database. No migration should be needed (index exists); if you believe one is, stop and report. No run logs or scratch files.
