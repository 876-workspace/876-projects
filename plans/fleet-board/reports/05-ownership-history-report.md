# Report 05: machine ownership, collection lease and usage history (plan Phase 2)

Nothing is committed, pushed, deployed or applied to a shared database. I applied the migrations to a throwaway database (`fleet_p2_scratch`, test container on port 55438) to check the SQL, and dropped it afterwards.

## What changed

**Schema and migration**
- Migration `apps/api/prisma/migrations/20261201020000_machine_ownership_usage_history/migration.sql`. It is additive, except that it replaces one unique index (below). It is not applied.
- `Machine.ownerUserId` and `Machine.visibility` (`private` default | `organization`) in `runtime.prisma`.
- Three new models in `delivery.prisma`:
  - `AgentLimitReading` (line 1106): append-only history.
  - `AgentLimitReadingHourly` (line 1131): hourly aggregates.
  - `AccountCollectionLease` (line 1154): one row per account.
- **Backfill gap.** The brief says to backfill the owner as the enrolling user, but no table records who enrolled a machine. Existing machines therefore keep `ownerUserId` null. A null-owner `private` machine is visible to service credentials only. The next enrollment by a person claims it (`delivery.machine-repository.ts:73`). Someone must run that re-enrollment, or set the owner by hand, for the two existing machines. I did not do either.
- **`AgentLimitSnapshot` key.** `scopeModel` is nullable, so the old unique index let Postgres keep duplicate account-wide rows.
  - The migration recreates `projects_agent_limit_snapshots_account_bucket_window_key` with `NULLS NOT DISTINCT`. This needs Postgres 15 or later. The test container runs 17, and production is expected to as well, but I did not check it.
  - Before the index is rebuilt, the migration merges existing duplicates: for each key with a null `scope_model`, it keeps the row with the newest `observed_at` (ties go to the larger id) and deletes the others.
  - I checked the merge on four rows in a scratch table. It kept the newest and left a row with a non-null scope untouched. Existing duplicates are merged when the migration runs, and I did not run it anywhere that matters.
  - Prisma cannot express `NULLS NOT DISTINCT`. `schema.prisma` keeps the plain `@@unique`. I assume `prisma migrate diff` will not flag it, but I did not run that.
- New id prefix `limitReading` (`apps/api/src/platform/ids.ts`).

**Ingest (`delivery.usage.ts:444-560`, history in `delivery.usage-history.ts`)**
- An identical reading only refreshes `observedAt` and the machine (`const unchanged`, line 505). Redelivery of the same reading is a no-op.
- An older reading never overwrites a newer one. This already existed, and I kept it.
- The lookup now matches `scopeModel` as `null` when it is absent. Before, `undefined` made Prisma drop the filter and match any row.
- `recordReadingIfChanged` (`delivery.usage-history.ts:46`) writes a history row only when one of these moved against the last history row: percent by 1 point or more, the state, the reset, or the cleared flag. `createMany` with `skipDuplicates` on the unique key (window and time) makes redelivery idempotent.
- **Retention.** `pruneUsageHistory` (line 93) folds readings older than 90 days into hourly rows, deletes them, then deletes hourly rows older than 12 months.
  - It runs from the existing cleanup cycle: `agent-session.service.ts` `list`, through `pruneUsageHistoryIfDue`. The call is not awaited, runs at most hourly per process, and swallows its own errors.
  - There is no new timer and no new job.

**Collection lease (`delivery.usage-history.ts:149`, `delivery.machine-service.ts:662`)**
- `acquireCollectionLeases` is one atomic upsert per account with a 10 minute TTL. The caller wins if there is no lease, the lease has lapsed, or the caller already holds it (renewal). Otherwise the holder is returned.
- Route `POST /delivery/machines/:machineId/collection-lease`. It needs the machine credential, like the heartbeat. The body is `{ accountRefs }` and the response is `{ granted, held }`. The contract is in `sdk/src/machines.ts` and the client method in `sdk/src/resources/machines.ts` (`collectionLease`). The existing six MCP tools are untouched.

**Ownership and reads (D02/D03/D05)**
- New `delivery.fleet-access.ts` holds the rule:
  - A service credential (`userId` null) keeps the unfiltered view.
  - A person sees what they own, plus `organization` records.
  - A private record with no owner is hidden from people.
- Enrollment records the enrolling person (`getActorUserId`) and an optional `visibility` (`delivery.machine-controller.ts`, `delivery.machine-repository.ts:73`). Re-enrollment never takes a machine from its owner.
- An account first seen on a person's machine inherits that machine's owner and stays private (`delivery.accounts-repository.ts`, `upsertAccountInstance`).
- Filtered at the service boundary:
  - `fleetStatus` (`delivery.machine-service.ts:410`): machines, accounts, usage windows, bindings, locks and suspended routes.
  - `listAccounts` and `retrieveAccount` (`delivery.accounts-service.ts:121,140`). Another user's private account reads as not found.
  - `usageSummary` limits (`delivery.usage.ts:750`).
- Not filtered: `drainMachine`, `requestMachineCommand` and `requestRunCleanup`. They call `fleetStatus` with no viewer and sit behind the service key. Per-user control of machines was not in this brief.
- `serializeMachine` and `machineSchema` now carry `ownerUserId` and `visibility`.

**Daemon (`cli/src/daemon`)**
- `usage-snapshot.ts:154-185`: a recording refresh asks the server for leases before reading. It skips every account not granted (collector reads `paused`). If the server cannot be asked, it reads on its own. A status view never asks.
- `usage-preflight.ts:178`: the `lease` dependency calls `projects.delivery.machines.collectionLease` with the stored machine credential.
- Heartbeat payloads were already change-only (`machine-monitor.ts`: each field is sent only when changed). The existing tests cover it, and I changed nothing there.
- The lease call is one small request per refresh (every 5 minutes), not part of the heartbeat.

## Checks

All tests ran one file group at a time through `eight76 heavy --class check` with `--maxWorkers=1`. `eight76` printed "this build is stale" each time; I did not rebuild it.

| Check | Command (from the package directory) | Result |
| --- | --- | --- |
| Schema | `pnpm exec prisma validate && pnpm run generate` in `apps/api` (dummy `PROJECTS_DATABASE_URL`) | valid; client generated |
| Migration SQL | `pnpm exec prisma migrate deploy` against the scratch database | all migrations applied, including the new one |
| Duplicate merge | SQL on a scratch table | kept the newest of three duplicates and the non-null-scope row |
| API unit | `vitest run … delivery.fleet-access.test.ts delivery.usage.test.ts` | 2 files, 38 passed |
| API real Postgres | `vitest run delivery.fleet-ownership.integration.test.ts` (temporary config pointing at the scratch database, deleted afterwards) | 7 passed |
| API machine, accounts, cleanup | `vitest run … delivery.accounts.test.ts delivery.machine.test.ts delivery.machine-repository.test.ts delivery.fleet-cleanup.test.ts` | first run: 1 failed (the accounts mock had no `agentLimitReading`). After adding it to the mock: accounts 7 passed, machine 18 passed. Repository and cleanup passed on the first run. |
| API other | `vitest run src/modules/agent-sessions src/http/__tests__/review-11-route-access.test.ts src/platform/time-ordered-record-ids.test.ts` | 9 files, 163 passed |
| SDK | `vitest run --maxWorkers=1 src/machines.test.ts` | 21 passed (first run had one failure from my invalid test fixture; fixed) |
| CLI usage | `vitest run … usage-snapshot.test.ts` | 9 passed |
| CLI other | `vitest run … usage-preflight.test.ts usage-preflight-command.test.ts usage-collector.test.ts machine-monitor.test.ts` | 4 files, 43 passed, 1 skipped (already skipped) |
| CLI daemon | `vitest run … daemon.integration.test.ts heartbeat.test.ts` | 2 files, 19 passed |

The real-Postgres test covers:
- two users in one organization: the second sees no private machine, account or usage, while the owner and a service credential see theirs;
- one winner when three machines race for one account's lease;
- renewal by the holder, refusal of a rival, and takeover after the lease lapses;
- the `NULLS NOT DISTINCT` key rejecting a duplicate account-wide row;
- history rows only on change, ignoring redelivery, sub-point moves and older readings;
- the 90-day fold into hourly rows, and deletion of hourly rows older than a year.

I added that test to `apps/api/vitest.delivery-db.config.ts`. It runs only when `PROJECTS_DELIVERY_DB_TESTS=1`. The shared `delivery_test` database needs the new migration first, and I did not apply it there.

I changed three existing tests, none loosened:
- `delivery.usage.test.ts`: the `select` assertion is now `objectContaining` because the lookup selects more columns, and the history module is mocked.
- `delivery.accounts.test.ts`: the mock store gains an `agentLimitReading` model.
- `delivery.machine.test.ts`: it mocks the lease module and gains two new tests, one for owner recording and one for the lease route's credential check.

## Not run

- **Typechecks.** `apps/api` and `sdk` were skipped as instructed. `cli` was skipped because `free -m` showed 2,975 MB available, under the 3 GB threshold. The new code is therefore unchecked by `tsc`. I re-read it for null versus undefined and Prisma types. The types most worth checking are `binding.machineId !== null` in `fleetStatus`, and the `LedgerRow` and `scopeModel` types around `recordReadingIfChanged`.
- The web app, MCP and the full suites were not run.
- No 24-hour soak, and no measurement of heartbeat bytes. Both belong to Phase 6.

## Open points for review

- The prune runs from `agent-session.service.ts` `list`, which the live view calls often. It is cheap after the first run each hour. A dedicated timer in the API would be cleaner, but the brief said to use the existing mechanism.
- A fold that reruns after a late reading keeps the old `last_percent` and updates min, max and count only.
- `requestMachineCommand`, `drainMachine` and `revokeMachine` are not per-user yet (see above).

## Cleanup

The scratch database is dropped, the temporary vitest config is deleted, and no worker, tmux session or dev server was launched. `fleet-reap` reported nothing of mine to remove.
