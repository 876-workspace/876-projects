---
title: True record of an ended session
---

## Summary

All five faults were true in the code, and all five are repaired. An ended session now leaves its open to-dos as skipped, has a reason that can be read back when it was taken over or its delivery closed, and has one spelling for a canceled status.

**Release order matters.** The migration, the API and the daemons of both machines belong together:

- From the migration on, the database refuses `cancelled` as a status. The API of today still writes it, so an end that stores it between the migration and the new API fails, also one that the sweep makes. Keep that time short.
- The Rex forwarder of today sends `endDetail` without `endReason` when a worker fails after its first minute, and the daemon does so for a worker that leaves only a report file. The new API refuses these calls, as the Brief asks. Until a daemon is updated, such an end should be recorded late, by the rule for lost workers (read in the code, not run). Update both daemons right after the API.

## Causes

| Issue     | Cause                                                                                                                                    |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| PROJ-1552 | `end` took the status of the to-dos from the outcome. `updateExecutionIfStatus`, which a final report uses, had a copy of the same rule. |
| PROJ-1558 | Takeover wrote a sentence. Closing a delivery wrote free text in three places: the root, canceled children and interrupted sessions.     |
| PROJ-1560 | The detail was read only inside the branch for a reason. The end of a session had the same fault as the runtime update.                  |
| PROJ-1564 | Only the branch for a failed start filtered its text. The notice also kept the unfiltered cause in its payload.                          |
| PROJ-1563 | Two writers used `cancelled`, the others `canceled`, and each reader knew both.                                                          |

## Changes

- **To-dos:** `delivery.open-todos.ts` is the only place that closes the open to-dos of ended sessions and their attempts, always as skipped. Every path that ends a session calls it: the end itself, a final report, a cancel, a takeover, the sweeps, the end of a runtime, a handoff and the closing of a delivery. The answer of `end` has a warning `TODOS_SKIPPED` with the number, which the tools already print.
- **Reasons:** `taken-over` is new in `AGENT_END_REASONS`, with label and hint. Its detail names the successor. Closing a delivery stores `completed`, `canceled` or `auto-ended` with the result as detail, only for a session that was still open.
- **Detail without reason:** both schemas refuse it and name `endReason`. The two callers in `cli` that did this no longer do.
- **Notices:** both texts are filtered once, before the branches, and the payload holds the filtered cause.
- **Spelling:** the session outcome and the status of an execution are `canceled` in the database, the types, the SDK, the tools and the web app. Migration `20270101120000_execution_status_spelling` rewrites both columns and adds the check on the status. `delivery.session-end.schemas.ts` holds the one translation of `cancelled`. `normalizeExecutionStatus` is gone.

## After the review

A Run was refused because of to-dos that the end of a session had skipped, while its list of requirements showed them as met. `SETTLED_TASK_STATUSES` in `delivery.completion.ts` is now the one list of settled to-dos: completed, canceled and skipped. The refusal, the requirements, the finalization, the preview of the plan repair and the count of lifecycle faults read it. A test ends a session as completed with an open to-do and then completes its Run.

A second review found that this also settled a correction left open, so its Run could complete (PROJ-1698). A skipped task of class `correction` now stays unresolved, in the refusal and in the list of requirements, and finishing the Run by hand or by the server closes it as canceled, like a pending one.

## What changes for a person

- **Live view:** a completed session with open to-dos ends below 100 percent, and those to-dos read "Skipped". A session that was taken over reads "Stopped: taken over". A worker that never started, ran longer than the startup window and had to-dos from its Brief is no longer folded away as a failed launch, because its to-dos are not pending any more.
- **Run:** the to-do count of a Run leaves skipped to-dos out, as before, so its total gets smaller instead of its done count larger.
- **Completing a Run:** a skipped to-do never holds a Run, and stays skipped when the Run completes. The Run keeps it in its record of unfinished work.
- **Phase:** the note for the next worker lists skipped to-dos under "Left". Without that line it would have lost what a lost worker left open.
- **A report before the last list:** a worker that files a final report first and sends its last to-do list afterwards finds its session ended, so to-dos it finished but did not mark read as skipped.

## Decisions I made

- Only the status and outcome of a session change their spelling. The status of a runtime, a launch request and its attempts, and a machine command have a status of their own, and the machines send them, so they stay and are in the findings. This reads the acceptance criterion together with the Constraints.
- The check is on the status column only, as the Brief says. The outcome is always written through the schema.
- Old rows with free text from a takeover keep it.
- The MCP tools offer only `canceled`. An agent that still holds the older tool list and sends `cancelled` to a new MCP server is told the accepted values. The translation is in the API only.

## Files outside Scope

- `delivery.repository.ts` beyond the takeover: one call in each path that ends a session, and the spelling.
- `delivery.commands-repository.ts`, `delivery.commands-service.ts`, `delivery.execution-service.ts`, `delivery.serializers.ts`, `run-task.serializers.ts`, `work-handoffs.agent-repository.ts`, `live-record.*`: the spelling or the one call.
- `plan-phases.checkpoint.ts`: the line for skipped to-dos.
- `cli`, `mcp`, `sdk`, `src`: the spelling, the new reason and the two callers.
- `scripts/database-schema-baseline.json`: one known violation less.

## What `git grep "'cancelled'"` still finds

- **The one translation:** `delivery.session-end.schemas.ts`.
- **Statuses of their own:** runtime (`runtime_status` and the process states of the daemon), launch requests and attempts, machine commands, the status of a delegation in the SDK and MCP, heavy jobs, and the words of the live view for a stopped row.
- **Other products and subjects:** customers, engagements, billing, subscriptions.
- **Foreign formats:** GitHub check runs, T3, Codex, Agy, Muse, Claude hooks, Rex stop reasons and the turn events of the runtimes.

No list of ended executions holds two spellings.

## Checks

| Check                                              | Result                                                                                                                                                                                                                                                                  |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| New tests on the old code                          | 12 of 13 fail, as they should. The migration test passes there, because it runs the migration file itself. The tests for the review point fail on the code before it                                                                                                    |
| API tests, all                                     | 7,213 passed, 0 failed, 893 skipped (they need a database)                                                                                                                                                                                                              |
| Database tests (`test:delivery-db`, PostgreSQL 16) | 519 passed, 3 failed. The same 3 fail on the plan branch without this change: `live-records` (size 6007 of 6000), `session-tree` (revision), `work-handoffs.settlement` (two reports)                                                                                   |
| Migration on a copy with 60,000 rows               | 20,000 canceled rows in one spelling, 60,000 rows and 50,000 ended ones before and after. A second run changes nothing                                                                                                                                                  |
| All migrations on an empty database                | Apply                                                                                                                                                                                                                                                                   |
| Command line tests                                 | Full run before the last fix: 2,958 passed, 5 failed. Two came from this change and are fixed: `engine` and `rex-forwarder` pass. The other 3 (`knowledge-sync`, `run-finalize`) fail without this change too, because this machine rewrites `git@github.com` addresses |
| MCP tests                                          | 1,212 passed, 3 expected failures                                                                                                                                                                                                                                       |
| SDK tests                                          | 2,191 passed                                                                                                                                                                                                                                                            |
| Web tests of agents, fleet and plans               | Passed                                                                                                                                                                                                                                                                  |
| Typecheck of API, web, SDK, MCP and CLI            | Clean                                                                                                                                                                                                                                                                   |
| `pnpm check:database`, `check:architecture`        | Pass                                                                                                                                                                                                                                                                    |
| ESLint on the changed files                        | 0 errors                                                                                                                                                                                                                                                                |

**Not run:** the other web tests, browser tests, the other database suites, anything on a real machine or a deployed service. The command line, MCP, SDK and web tests were not repeated after the review point, which changes only the API.

## Known limitations

- Nothing was deployed, and no live database or machine was touched.
- Calendar events were not looked at. The other parts with the same fault are in the findings.

## After the merge of the plan branch

Checked on `e71f453ec`, which holds the plan branch up to phases 1, 4, 6 and 18. These results replace the ones above where they differ.

**One test was broken by the merge and is repaired.** A test of phase 1 in `mcp/src/agent-session-tools.test.ts` ended a session with `cancelled`, which the tool no longer accepts. One of its four cases failed. The other three expect a refusal, so they passed because of the spelling and not because of the rights check. The test now sends `canceled`, and all 49 tests of the file pass.

No new path was found that ends a session without skipping its to-dos. The senders of an end detail that were read send its reason too.

| Check                                                                  | Result                                                                                               |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Typecheck of SDK, API, MCP, CLI and web (`tsc --noEmit`)               | Clean                                                                                                |
| API tests of `agent-sessions`, `delivery` and `work-handoffs`          | 1,976 passed, 0 failed, 462 skipped (they need a database)                                           |
| `test:delivery-db` (PostgreSQL 18, own cluster, `delivery_test_02`)    | 517 passed, 6 failed, see below                                                                      |
| `module-state` migration and `delivery.reports` files, alone           | 18 passed                                                                                            |
| All migrations on an empty database, then the spelling migration again | Apply. The second run updates 0 rows                                                                 |
| Changed test files of `cli` (8)                                        | 363 passed                                                                                           |
| Changed and related test files of `mcp` (5)                            | 92 passed, 1 failed (the test above), 3 expected failures. The repaired file passed alone afterwards |
| Changed test files of the web app (3)                                  | 119 passed                                                                                           |
| Related test files of the SDK (3)                                      | 20 passed                                                                                            |
| `pnpm check:database`, `pnpm check:architecture`                       | Pass                                                                                                 |
| Prettier and ESLint on the changed test file                           | Pass                                                                                                 |

The 6 database failures:

- Three are the ones named above: `live-records` (6007 of 6000), `session-tree` (revision) and `work-handoffs.settlement` (two reports). They also fail with PostgreSQL 18.
- Two come from this run's setup: the `module-state` migration test accepts only port 55438 and the name `delivery_test`. A copy with the port and name of this cluster passed.
- One, the report backfill in `delivery.reports`, ran into the 30 second limit in the full run and passed alone.

**Not run:** full test suites of `cli`, `mcp`, SDK and web, browser tests, the other database suites, the migration on 60,000 rows, anything on a real machine or a deployed service.

### Before the merge into the plan branch

The plan branch moved on (phases 7, 9 and 17). A trial merge has no conflicts, but one test of phase 9 then fails: in `src/features/agents/presence/execution-list.test.tsx`, the case `canceled` of "keeps and counts a %s parent before its child" passes `outcome: 'cancelled'`. Change it to `canceled`. With that change all 59 tests of the file passed in a temporary copy. The trial copy was made before phases 7 and 17 arrived; their changes do not use either spelling of a session outcome.
