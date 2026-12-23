# Session reconcile on the Worker cron report

Issue: PROJ-1207

## Summary

Session reads and lists no longer start a tenant reconcile. A one-minute Worker cron runs it for every tenant with an open execution. Not deployed.

## Changes

- `scheduled()` picks its jobs by `controller.cron`: `0 * * * *` runs the AI catalog sync and the close of expired handoffs, `* * * * *` runs the reconcile. Each job has its own `waitUntil`. A cron string with no job throws, so a mismatch with `wrangler.jsonc` shows as a failed run.
- `reconcileOpenTenants()` lists the tenants with an execution that has no `finishedAt` (one `GROUP BY` query, at most 500 tenants) and calls `reconcileTenantIfDue()` for each, one at a time. It logs a warning when it reaches the 500 limit. If the list query fails, the cron run fails.
- `scheduleReconcile()` and its calls in `retrieve()` and `list()` are deleted. They were the only callers of `reconcileTenantIfDue()`, so no write path called it and none was changed.
- The 30 s throttle, the advisory lock and the error log of `reconcileTenantIfDue()` are unchanged. It catches and logs each tenant's failure by name and message, so `reconcileOpenTenants()` adds no second catch.

## Changed files

- `apps/api/src/worker.ts`
- `apps/api/src/worker.test.ts`
- `apps/api/wrangler.jsonc`
- `apps/api/src/modules/agent-sessions/agent-session.service.ts`
- `apps/api/src/modules/agent-sessions/agent-session.service.test.ts`
- `apps/api/src/modules/agent-sessions/agent-session.repository.ts`
- `apps/api/src/modules/agent-sessions/agent-session.repository.test.ts`
- `apps/api/src/modules/ai-catalog/__tests__/catalog-worker-config.test.ts`
- `.changeset/session-reconcile-cron.md`

## Verification

Run in `apps/api` unless noted.

| Check | Result |
| --- | --- |
| `npx vitest run src/worker.test.ts src/modules/agent-sessions src/modules/ai-catalog/__tests__/catalog-worker-config.test.ts` | 236 passed in 9 files |
| New read, cron and tenant tests against the old service and worker | 9 failed, as expected |
| `NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit` | No errors |
| `npx eslint --config eslint.config.mjs` on `worker.ts`, `worker.test.ts` and `agent-sessions` | No errors, 6 warnings on lines this phase did not change |
| `npx vitest run` (whole API suite) | 7,664 passed, 86 failed in 30 files. The same 86 fail on the integration branch without this phase |
| `npx vitest run --config vitest.delivery-db.config.ts` on the delegation lifecycle and work handoff tests, local PostgreSQL 16 | 136 passed |
| One-off script on local PostgreSQL: four tenants, two of them with a session silent for two hours | A read and a list ended nothing. Two overlapping `reconcileOpenTenants()` runs ended the two silent sessions and left the live one |
| Run on Cloudflare Workers | Not run: it needs a deploy |

## Deviations

- `catalog-worker-config.test.ts` is outside the Brief's scope. It asserted that the hourly cron is the only one, so it now expects both.
- The changeset is outside the Brief's scope. The repository's release rule asks for one when a service's behaviour changes.
- Prettier also reformatted a few untouched lines in `agent-session.repository.ts` and its test.

## Known limitations

- **Only the Worker has the cron.** The plain Node server (`apps/api/src/server.ts`, used by `pnpm dev` and by a self-hosted installation) and the Vercel configuration (`vercel.ts`) do not run it. There, silent sessions stay open now that reads no longer end them.
- The open-tenants query has no matching index and scans `projects_executions` once a minute. With 100,000 synthetic rows on local PostgreSQL it took 14 ms, and 0.2 ms with a partial index on `(tenant_id) WHERE finished_at IS NULL`.
- Tenants are visited in id order. Past 500 tenants with open executions, the later ones are skipped and the warning is logged.
- The reconcile also runs for a tenant whose delivery module is switched off, which a read never did.
- `keepAlive()` in `apps/api/src/http/shared-cache.ts` has no caller left. The file is outside this phase's scope.

## Follow-up actions

- Decide how a Node installation ends silent sessions, for example a one-minute timer in `server.ts`.
- Add the partial index in a later migration if the table grows.
- Delete `keepAlive()` once PROJ-1206 is merged, if it does not use it.
- After the deploy, confirm in Workers observability that `* * * * *` runs each minute and that the CPU of session reads falls.
