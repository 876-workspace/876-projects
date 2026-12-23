# Session reads without whole Run trees report

Issue: PROJ-1210

## Summary

The session list, start and the fleet read now load only what they return. A list takes 6 statements and a fleet read 5, whatever the size of the Run, the history or the fleet. A start takes 13 to 23, also constant; three of them read the session back, where the old code loaded every execution, report and event of the Run. Answers are unchanged. The single read (`retrieve()`) is not switched, as the Brief asks. Not deployed.

## Query counts before and after

Local PostgreSQL 16, one Run of 300 executions over 3 levels, 40 other Runs, 40 runtime events for each execution. Counts are SQL statements with `COMMIT`, from `apps/api/src/db/query-count.ts`. Times are the mean of 8 calls.

| Route                                                           | Statements before | Statements after | Processor ms before | Processor ms after |
| --------------------------------------------------------------- | ----------------- | ---------------- | ------------------- | ------------------ |
| List, live, 50                                                  | 46                | 6                | 332                 | 90                 |
| List, live, 5                                                   | 46                | 6                | 347                 | 33                 |
| List, all, 100                                                  | 34                | 6                | 395                 | 89                 |
| Start again by native ref (root)                                | 72                | 13               | 202                 | 49                 |
| Start under a worker                                            | 125               | 23               | 270                 | 25                 |
| Fleet, 12 machines, 10 accounts, 500 readings for each window   | 17                | 5                | 75                  | 12                 |
| Fleet, 36 machines, 10 accounts, 1,000 readings for each window | 17                | 5                | 174                 | 12                 |
| Single read (`retrieve()`, unchanged)                           | 67                | 67               | 218                 | 237                |

With 40,000 past executions in the same tenant and a Run of 100, mean of 3 calls:

| Route                | Wall ms before | Wall ms after | Processor ms before | Processor ms after |
| -------------------- | -------------- | ------------- | ------------------- | ------------------ |
| List, live, 50       | 397            | 103           | 318                 | 65                 |
| List, all, 50        | 849            | 350           | 634                 | 207                |
| Start under a worker | 316            | 44            | 154                 | 25                 |

## Changes

- **List.** One statement reads outlines (who is under whom, state and dates) of the open and recently ended sessions, at most 2,000 and their ancestors. The filters and the limit choose sessions from the outlines. A second statement reads the full rows of the chosen trees and rolls their reports, bindings, items, events, files and tokens up in SQL. A third reads the evidence behind milestones and attempts.
- **Start.** The new `sessionById()` answers a start with the same two loaders for one session: its ancestors, its siblings' names and everything under it. The lookups by native ref and by parent read only the columns that a start uses, the search for the root of a new worker no longer loads the Run, and the tenant is resolved once.
- **Fleet.** One statement reads machines, enrollments, harnesses, suspended routes, running bindings, limits, locks and accounts. The usage history returns the newest 40 points of each window from SQL instead of loading seven days of readings and dropping most of them. `/delivery/fleet/accounts` and the usage summary share that history query.
- `readSections()` (`apps/api/src/db/json-sections.ts`) runs several row queries in one statement and returns each as JSON.
- The old list path (`list`, `byIds`, `withAncestors`) and `listActiveBindings` are deleted, after the comparison below.

## Changed files

- `apps/api/src/db/json-sections.ts` (new)
- `apps/api/src/modules/agent-sessions/agent-session.tree-repository.ts` and its test (new)
- `apps/api/src/modules/agent-sessions/agent-session.service.ts`, `agent-session.repository.ts` and their tests
- `apps/api/src/modules/agent-sessions/agent-session.mapper.ts` (one constant is now exported)
- `apps/api/src/modules/agent-sessions/__tests__/session-tree.fixture.ts`, `session-tree.integration.test.ts` (new)
- `apps/api/src/modules/delivery/delivery.fleet-repository.ts`, `delivery.run-evidence.ts` (new)
- `apps/api/src/modules/delivery/delivery.machine-service.ts`, `delivery.machine-repository.ts`, `delivery.locks-repository.ts`, `delivery.usage-history.ts`
- `apps/api/src/modules/delivery/__fixtures__/fleet.fixture.ts`, `fleet-read.ts`, `__tests__/delivery.fleet-read.integration.test.ts` (new)
- Tests that mocked the replaced reads: `delivery.accounts`, `delivery.machine`, `delivery.fleet-cleanup`, `delivery.fleet-accounts`, `delivery.fleet-status-access`, `delivery.locks-repository`, `delivery.usage-history`
- `apps/api/vitest.delivery-db.config.ts`
- `.changeset/bounded-session-and-fleet-reads.md`

## Verification

Run in `apps/api`.

| Check                                                                                                                                                                                                                                                                                                          | Result                                                                                                                                                                             |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npx vitest run src/modules/agent-sessions src/modules/delivery src/db`                                                                                                                                                                                                                                        | 1,917 passed, 178 skipped (they need a database)                                                                                                                                   |
| `npx vitest run --config vitest.delivery-db.config.ts session-tree delivery.fleet` on local PostgreSQL 16: the new query-count, timing and equality tests, and fleet ownership                                                                                                                                 | 16 passed in 3 files                                                                                                                                                               |
| `npx vitest run --config vitest.delivery-db.config.ts lifecycle work-handoffs managed-delegations` on local PostgreSQL 16                                                                                                                                                                                      | 143 passed in 7 files                                                                                                                                                              |
| `NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit`                                                                                                                                                                                                                                                      | No errors                                                                                                                                                                          |
| `npx eslint --config eslint.config.mjs` on the changed files                                                                                                                                                                                                                                                   | No errors, 6 warnings on lines this phase did not change                                                                                                                           |
| `npx vitest run` (whole API suite)                                                                                                                                                                                                                                                                             | 7,663 passed, 86 failed in 30 files. The same 86 fail without this phase                                                                                                           |
| Old code against new code on one fixture, before the old path was deleted: 48 list queries (state, limit, project, harness, parent, root and readable projects), every session of a Run of 60 and every fifth of a Run of 300 as the answer of a start, 4 kinds of start, and 18 fleet reads for three viewers | All equal                                                                                                                                                                          |
| `EXPLAIN ANALYZE` of each new statement with 40,000 past executions                                                                                                                                                                                                                                            | Every statement under 35,000 cost units, so PostgreSQL does not compile it first (JIT). An earlier form of the outline query took 1.3 s that way and was rewritten; it takes 16 ms |
| Production timings                                                                                                                                                                                                                                                                                             | Not run: they need a deploy                                                                                                                                                        |

## Deviations

- **A start takes more than 6 statements.** The read that answers it takes 3. The rest are the start's own locks, checks and writes, which are left as they are. The number is constant in Run size.
- **The loader reads everything under the session, not only its direct children.** A start answers with the whole subtree, and requirement 6 asks for equal values.
- The fleet read had no per-machine or per-session query left to remove. Its cost was 17 separate reads and the unbounded usage history.
- Rows that the old queries returned in no fixed order now have one: the workers linked to a task and children with the same start time in a start's answer, and the agents of a machine. The comparison sorts them.
- `execute()` and `lockedSession()` in `agent-session.service.ts` changed slightly so that a start can reuse the tenant and lock a narrower row. `update()` and `end()` behave as before.
- The changeset is outside the Brief's scope. The repository's release rule asks for one.

## Known limitations

- The list still scans the tenant's executions once to choose the sessions, as before: no index covers `finished_at`. With 40,000 executions that takes 16 ms for the live list and about 125 ms for `state=all`.
- `work_item_development_links` has no index on `run_id`, so the milestone query scans the tenant's pull request and deploy links, as before.
- `retrieve()`, `update()` and `end()` still load the whole Run.
- A live tree keeps all of its ended workers in the answer, so a list of large Runs is still large: 1.27 MB in the table's first row.

## Overlap with PROJ-1206

`perf/api-session-reads` held only its plan when this was written, so nothing was merged from it. Its work will meet this one in `agent-session.service.ts`, where `treeWithReports()` takes an optional argument with rows that are already loaded and `lockedSession()` calls a new `lockedRow()`. `retrieve()` and the single-read schemas are untouched, and one word changed in `agent-session.mapper.ts`.

## Follow-up actions

- Let the single read use `sessionById()` once PROJ-1206 is merged.
- In a later migration, consider an index on `projects_executions (tenant_id, finished_at)` and one on `work_item_development_links (tenant_id, run_id)`.
- After the deploy, compare the processor time of the three routes with the table in the Brief.
- Still open from phase 1: only the Cloudflare Worker ends silent sessions. The plain Node server needs a timer of its own.
