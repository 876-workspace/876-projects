# Launches without a limit on workers

Phase 1, D01. Issue: PROJ-1544.

## Summary

876 no longer refuses a launch because of the number of workers an orchestrator has. The setting, its check, the second check inside the transaction and the error are gone. All readers of ended sessions use one list, which holds both spellings of "canceled".

## Cause

As the Brief says. `delegation.maxConcurrentWorkers` had 20 as default and as highest value. The count of open workers used a list that held `canceled`, while ended sessions are stored as `cancelled`, so they stayed open in the count.

## Changes

- `delivery.lifecycle.ts`: `TERMINAL_EXECUTION_STATUS_LIST` holds `cancelled` too, and `isTerminalExecutionStatus` uses the list alone. The five places that added it by hand no longer do.
- `delivery.repository.ts`, `findOpenExecutionByNativeRef`: had its own copy of the same seven words and now uses the list. The Brief does not name this place.
- `delivery.plan-import.ts`: uses the shared list. Before, a report that is still partial, for an Execution that was killed, interrupted or out of quota, asked to set it back to running. That is refused and ended the whole import. It is now a `conflict` entry, as for a failed Execution.
- The limit: the preference, the field of `DelegationRules`, both checks, `maxOpenChildren`, `OpenChildLimitReachedError`, `openSlotWhere`, `countOpenChildren`, the error `projects/delegation-limit-reached` and their tests are removed.
- One changeset.

`live-record.repository.ts` and `live-record.mapper.ts` needed no change: both test for `completed`, `canceled` and `cancelled` before they use the list.

## Own decisions

- A stored value of the removed key stays in the database and is ignored. The resolver already reads only the keys it knows, so nothing was repaired and no migration was added.
- A read that names the removed key is still refused as unknown, like any other wrong key. See Release.

## Release

A daemon from before this change asks the API for the removed key together with all its other settings. The new API refuses that read, and the daemon then starts workers without the project's model rules, feature settings and agent types. This lasts from the API deploy until the daemon is rebuilt and restarted. Hold new launches between steps 3 and 4 of the runbook. The new daemon works with the old API.

## Acceptance criteria

| Criterion | State |
| --- | --- |
| `git grep` finds only the slot rule of a machine | Met for the code. Three other kinds of lines remain: the database test of the stored value, which has to name the key; the changeset, which names the setting; and the files of this plan. In `mcp/src/delegate-tools.ts:338` the words "local workers at once" mean "immediately". |
| No reader adds `'cancelled'` by hand | Met. |
| The four cases pass | Met. |

## Checks

| Check | Result |
| --- | --- |
| New tests on the old code | 25 open workers, stored value 2 and the killed Execution of an import: failed, as they should. The live view case passed before too; it guards the order of the conditions. |
| The four cases on the new code | Pass. The depth case is the existing test "uses the smaller of the Run and preference depth limits". |
| Delivery and session tests of `apps/api`, after the list change | 1,929 passed, 291 skipped (they need a database) |
| Changed test files, preferences and errors of `apps/api`, at the end | 370 passed, 9 skipped |
| `pnpm test:api:delivery-db`, PostgreSQL 16 | 509 passed, 3 failed. The same 3 fail on the base `310d68bf` with the same messages, see the findings. |
| `sdk` tests | 2,154 passed |
| `mcp` tests | 1,193 passed, 3 expected failures |
| `cli`, `src/daemon/delegations.test.ts` | 62 passed |
| Typecheck of `sdk`, `apps/api`, `mcp`, `cli` and the web app | Pass |
| ESLint on the changed files | 0 errors, 2 warnings that were there before |
| `pnpm check:database` | 1 violation, `ReminderOffset.retryAt`, also on the base. This phase changes no schema. |
| `pnpm check:architecture`, `check-ai-attribution` | Pass |

On GitHub, "Commit rules" and "PR policy" pass. "verify" fails at `pnpm check:database`, as above, so its later steps do not run there.

Not run: the other tests of `cli` and the web app's tests.

## Known limitations

- Two spellings are still stored (finding 6).
- The database tests ran on PostgreSQL 16; the README names 17.
