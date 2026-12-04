# Keep-alive settings per account

## Summary

Accounts now store an opt-in keep-alive policy. The CLI and Fleet can read and edit the setting. The API validates models against recent daemon inventory for that account and reports when it has no offered list.

## Work performed

Reviewed the inherited implementation and verified account saves through Express, migration SQL on PostgreSQL, and policy execution through the daemon tests.

## Changes

Added the nullable account setting, additive migration, API and SDK method, CLI command, and Fleet form.

## How it works now

- The daemon uses the saved model, observes the organization and user preferences, and requires a collection lease. It supports after-reset, local schedule, and queued-launch policies. Later quota readings update the existing ping record.
- Fleet and the CLI use bucket suggestions as hints. Antigravity encodes effort in the model ID.

## Verification

| Check                                                                                                                                                                                                                       | Result                                                                                                                                                                     |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm --filter @876/agent-runtime exec vitest run --maxWorkers=1 src/daemon/{accounts-command,accounts-keepalive-command,buckets,engine-admission,keepalive,keepalive-command,machine,machine-monitor,ping-models}.test.ts` | observed 99 passed.                                                                                                                                                        |
| `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/delivery/delivery.accounts-keepalive.test.ts src/modules/delivery/__tests__/delivery.machine{,-repository}.test.ts`                             | observed 36 passed. The HTTP round trip uses mocked Prisma storage.                                                                                                        |
| `pnpm exec vitest run --maxWorkers=1 src/features/fleet/{account-keepalive-settings,fleet-board-pages}.test.tsx`                                                                                                            | observed 12 passed.                                                                                                                                                        |
| `pnpm --filter @876/projects exec vitest run --maxWorkers=1 src/{accounts-keepalive,delivery-catalog,preferences/catalog}.test.ts`                                                                                          | observed 30 passed after restoring the workspace SDK dependency links.                                                                                                     |
| `pnpm --filter @876/projects exec vitest run --maxWorkers=1 src/{accounts-keepalive,delivery-catalog,machines,preferences/catalog}.test.ts`                                                                                 | observed 50 passed and three quota-label failures. All three also failed with `pnpm exec vitest run --maxWorkers=1 src/machines.test.ts` in a temporary archive of `HEAD`. |
| `PROJECTS_DATABASE_URL=postgresql://localhost:5432/projects pnpm --filter @876/projects-api exec prisma validate`                                                                                                           | observed a valid Prisma schema with existing relation warnings.                                                                                                            |
| `psql -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -p 55438 -U postgres -d delivery_test`                                                                                                                                             | observed the migration, JSON update, and nullable default on a temporary table. Rolled back the transaction.                                                               |
| `pnpm check:database`                                                                                                                                                                                                       | observed 11 existing schema rule violations. `node scripts/check-database-schema.mjs` in a temporary archive of `HEAD` returned the same 11.                               |
| `docs.check`                                                                                                                                                                                                                | observed 18 open documentation items with the gate off. The first call needed explicit project and Run IDs.                                                                |
| `git diff --check`                                                                                                                                                                                                          | observed a clean diff.                                                                                                                                                     |
| Typechecks                                                                                                                                                                                                                  | not run as requested.                                                                                                                                                      |
| Live provider pings and owner account updates                                                                                                                                                                               | not run. This Brief requests the setup commands only.                                                                                                                      |

## Not done

The 18 documentation items identified by `docs.check` remain open with the gate off. The owner commands below remain unapplied.

## Known limitations

The delegated 876 credential returned the Brief and session but could not read the full project or Run sections. Native harness todos were unavailable, so the session carried the task list. A temporary SDK baseline run rewrote local SDK dependency links. The links were restored and the focused SDK tests passed afterward.

## Account setup commands

These commands enable after-reset keep-alive for the named accounts. Organization and user preferences still apply. The plan records Gemini as the offered bucket for `agy2` and `agy3`.

```bash
eight76 accounts keepalive claude --enable --policy after-reset --model claude-haiku-5-5 --effort low
eight76 accounts keepalive claude2 --enable --policy after-reset --model claude-haiku-5-5 --effort low
eight76 accounts keepalive claude3 --enable --policy after-reset --model claude-haiku-5-5 --effort low
eight76 accounts keepalive codex --enable --policy after-reset --model gpt-6-luna --effort low
eight76 accounts keepalive agy2 --enable --policy after-reset --model gemini-4-hydrogen-low
eight76 accounts keepalive agy3 --enable --policy after-reset --model gemini-4-hydrogen-low
```
