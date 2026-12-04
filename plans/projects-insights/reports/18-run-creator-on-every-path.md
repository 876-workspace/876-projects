# Run creator attribution and open Goal access

## Summary

Plan import, Run creation, managed delegation and agent sessions now resolve the human responsible for a new Run. A delegated request reads the creator of its own Execution’s Run within the request organization. The resolved creator is used for Run attribution. Issue claim ownership and plan approval still use their original actor checks.

## Changes

### Work performed

- Added the shared Run creator resolver and passed the result through Run creation, plan import, managed delegation and agent sessions.
- Added a restricted Project check to the open Goal metric and wrote a SQL backfill for historical Run creators.

### How it works now

- Joining an open Run can fill an empty creator field. The tenant-scoped update requires the field to be null so concurrent joins and retries preserve the first value written.
- The open Goal metric returns zero for a Project outside a restricted caller’s readable Projects.
- The migration fills missing Run creators from the Run’s Issue creator within the same tenant.

### Backfill SQL

```sql
UPDATE projects_runs AS r
SET created_by_user_id = i.creator_user_id
FROM projects_issues AS i
WHERE r.created_by_user_id IS NULL
  AND i.tenant_id = r.tenant_id
  AND i.id = r.issue_id
  AND i.creator_user_id IS NOT NULL;
```

The Run schema has no parent Execution field, so the parent-Execution step does not apply. The Issue creator step was not run and its eligible row count is unknown. Rows without an Issue creator remain null.

## Changed files

- `apps/api/src/http/session-auth.ts`
- `apps/api/src/modules/agent-sessions/agent-session.controller.ts`
- `apps/api/src/modules/agent-sessions/agent-session.routes.test.ts`
- `apps/api/src/modules/agent-sessions/agent-session.service.test.ts`
- `apps/api/src/modules/agent-sessions/agent-session.service.ts`
- `apps/api/src/modules/delivery/__tests__/delivery.managed-delegation-service.test.ts`
- `apps/api/src/modules/delivery/delivery.controller.ts`
- `apps/api/src/modules/delivery/delivery.managed-delegation-service.ts`
- `apps/api/src/modules/delivery/delivery.plan-import.test.ts`
- `apps/api/src/modules/delivery/delivery.plan-import.ts`
- `apps/api/src/modules/delivery/delivery.repository.ts`
- `apps/api/src/modules/statistics/statistics.repository.test.ts`
- `apps/api/src/modules/statistics/statistics.repository.ts`
- `apps/api/prisma/migrations/20261204010000_backfill_run_creators/migration.sql`
- `apps/api/src/modules/delivery/__tests__/delivery.run-attribution.test.ts`

## Verification

Run the API test and Prisma commands from `apps/api` with `PROJECTS_DATABASE_URL` and `PROJECTS_DIRECT_DATABASE_URL` set to `postgresql://invalid:invalid@127.0.0.1:9/none`.

| Command | Result | Observation |
| --- | --- | --- |
| `eight76 heavy --class test -- ./node_modules/.bin/vitest run src/modules/delivery/__tests__/delivery.run-attribution.test.ts src/modules/delivery/delivery.plan-import.test.ts src/modules/delivery/__tests__/delivery.managed-delegation-service.test.ts src/modules/agent-sessions/agent-session.service.test.ts src/modules/agent-sessions/agent-session.routes.test.ts src/modules/statistics/statistics.repository.test.ts --maxWorkers=1` | 252 tests passed in six files. | observed |
| `eight76 heavy --class check -- ./node_modules/.bin/tsc --noEmit` | Exited 137 without diagnostic output. | observed |
| `NODE_OPTIONS=--max-old-space-size=2300 eight76 heavy --class check --memory 2.5g -- node /tmp/projects-run-creator-check.vgk1pB/check.cjs <changed TypeScript files>` | Checked each file separately with the API TypeScript configuration. Ten files had zero diagnostics. The other four reported 15 diagnostics on existing code. | observed |
| `./node_modules/.bin/prisma validate` | Passed with existing SetNull relation warnings. | observed |
| `./node_modules/.bin/prisma generate --schema /tmp/projects-run-creator-check.vgk1pB/schema` | Generated an isolated client from the current branch schema for follow-up verification. | observed |
| `NODE_OPTIONS=--max-old-space-size=1800 eight76 heavy --class check --memory 2g -- node /tmp/projects-run-creator-check.vgk1pB/fresh-check.cjs src/modules/agent-sessions/agent-session.service.ts` | The fresh client cleared both missing Issue claim accessor diagnostics. Two Execution update type mismatches remained on existing code. | observed |
| `CHECK_HEAD=1 CHECK_SHARED=1 NODE_OPTIONS=--max-old-space-size=1500 eight76 heavy --class check --memory 1700m -- node /tmp/projects-run-creator-check.vgk1pB/fresh-check.cjs src/modules/agent-sessions/agent-session.service.ts src/modules/delivery/delivery.plan-import.ts src/modules/delivery/delivery.repository.ts src/modules/statistics/statistics.repository.ts` | The statistics scope diagnostic reproduced on `HEAD`. The three other baseline compilations exhausted their JavaScript heaps. Source comparison against `HEAD` confirmed that the reported expressions were unchanged. | observed |
| `git diff --check -- apps/api plans/projects-insights/reports/18-run-creator-on-every-path.md` | Passed. | observed |
| `projects_workflow docs.check` | Completed with the gate off. The checker listed seven open documentation items and reported nothing required for this Brief. | observed |
| `./node_modules/.bin/prisma migrate deploy` and backfill row counts | Deferred to deployment. The Brief precludes querying the database. | not run |

## Deviations

- Ran the installed Vitest binary through the fleet test queue. The workspace’s pnpm wrapper attempted a dependency reinstall and aborted because it could not prompt before replacing modules.
- 876 Projects registered the Brief and session. The delegated credential could not read the standalone Project and Run context sections.
- The harness exposed no native todo tool. Work progress was recorded through `projects_session update`.

## Follow-up actions

### Not done

Apply the backfill during the authorized deployment and record the affected row count.
