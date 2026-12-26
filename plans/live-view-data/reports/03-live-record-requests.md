# Live record requests written

## Summary

The API has the five read requests under `/delivery/live`, with pages, `expand[]` and the Project access rules. The changed tests and the database tests of the module pass. The full typecheck of `@876/projects-api` did not complete on hz-main and is still to be run. The access matrix test has two failures that also happen with its unchanged file. Nothing is committed.

## Changes

- `live-record.routes.ts`, `.schemas.ts`, `.controller.ts`, `.service.ts`, `.repository.ts` and `.mapper.ts` are new, in `apps/api/src/modules/agent-sessions/`.
- `live/not-found` is in the error catalogue. A refused worker token names `execution.self.read` for these paths.
- The functions the Brief names are exported, not copied. `run_root` and `strays` are now one SQL fragment, `runRootsAndStrays`, that `lineageOutlines` and the counts both use.
- The access matrix test covers the list and the four paths with an id, and first checks that an admin can read them. Its fixture has a running orchestrator and agent on each Project.

## Changed files

- `apps/api/src/modules/agent-sessions/live-record.{routes,schemas,controller,service,repository,mapper}.ts` (new)
- `apps/api/src/modules/agent-sessions/live-record.mapper.test.ts`, `live-record.routes.test.ts`, `__tests__/live-records.integration.test.ts` (new)
- `apps/api/src/modules/agent-sessions/agent-session.{routes,service,mapper,live,tree-repository}.ts`
- `apps/api/src/http/errors.ts`, `internal-auth.ts`, `__tests__/project-access-matrix.integration.test.ts`
- `.changeset/live-record-requests.md` (new)

## Sizes and statements

Measured on the example of the plan (6 orchestrators of 35 agents), by calling the service as an admin. The statements include those of the transaction, not those of the route's guards.

| Read | Characters | Limit | Statements |
| --- | --- | --- | --- |
| Level 1, 6 orchestrators | 5,875 | 6,000 | 11 |
| Level 1 with `expand[]=data.agents` | 66,793 | None | 21 |
| One orchestrator | 951 | 1,000 usual | 10 |
| Level 2, 20 agents | 19,737 | 24,000 | 10 |
| One agent | 979 | 1,200 usual | 10 |
| Level 3, a list of 1 todo | 432 | 30,000 for 50 | 6 |

The longest records are 1,435 characters for an orchestrator, 1,583 for an agent and 551 for a todo, against 1,600, 1,600 and 600.

With 5 and with 200 finished agents under one orchestrator, the statements are the same: level 1 11, level 1 expanded 17, one orchestrator 10, agents 10, todos 6.

## Verification

| Check | Result |
| --- | --- |
| The 12 unit test files of `agent-sessions`, one at a time with `--maxWorkers=1` | 278 passed |
| `test:delivery-db`: `live-records`, `session-tree`, `session-polling` and `session-takeover`, on a throwaway Postgres 17 | 35 passed |
| `src/http/__tests__/runs-routes.test.ts` | 1 passed |
| Access matrix, whole file | 5 passed, 2 failed, see below |
| Access matrix, the route loop limited to the four live paths, with the admin read and the list check | 3 passed |
| Typecheck of the new source files and what they import | 1 error in the new code, fixed afterwards and not checked again. 2 other errors come from the narrowed file list |
| Full `pnpm --filter @876/projects-api typecheck` | Not completed: out of heap at 3,584 MB and at 5,120 MB, and killed (exit 137) at 6,656 MB |
| Typecheck of the test files, ESLint, dependency boundaries | Not run |

The two failures of the access matrix, both seen also with the test file of HEAD:

- `accounts for every mounted GET route`: 71 routes under `x/` and elsewhere are not covered. None is a live path.
- `enforces the one access function`: a member gets 200 instead of 404 on `milestone-promotions/origin/:projectId` for a private Project. This looks like a real access defect outside this phase. The loop stops there, which is why the live paths were also run alone.

The 6,656 MB typecheck was running at about 13:30, when hz-main ran out of memory. It is very likely the cause. Check that no other worker on the machine lost a process then.

## Deviations

- Line numbers in the Brief had moved. The names all matched.
- `createLiveRecordRouter(auth)` takes the guard list as its argument.
- `current_todo.title` and `queue.detail` are cut at 120 characters. At 300, the longest orchestrator would pass 1,600.
- The standing Issue gives `issue: null` also for an agent. For an Issue of a hidden Project, `issue` keeps the id and `issue_key` is null, and its title is not used to name the agent.
- A queued Execution without a runtime binding takes `machine` from its queue request.
- No owning module has a public read by a list of ids for Projects, Goals, Issues, Briefs or reports, so the live repository reads their tables.
- The `machine` filter takes one statement of its own, because the ownership facts hold no machine id.
- `nameOwners` accepts any record with `userId`, `userName` and `workers`.

## Known limitations

- **A page can skip agents.** As the Brief says, `starting_after` is looked up where that agent is now. If it finished between two pages, it has moved towards the end, and the agents that were after it are not returned. With `state[]=running` the next page is then empty. A cursor that also holds the old state and start time would prevent this; that changes the contract.
- The open queue requests are read by tenant and state. `projects_run_dispatch_items` has no index on those two columns, only on `(tenant_id, machine_id, state)` and `(tenant_id, run_id, state, priority)`, and none on `(tenant_id, task_id)`, which `recordRows` filters by. No query plan was captured.
- A level 1 request that expands `agents` reads the lineage of each orchestrator, one statement each.
- No test reads the content of an expanded Goal, report or user. Their statement runs in the database test.

## Follow-up actions

- The orchestrator: run the full typecheck and ESLint on powerhouse before the merge.
- The orchestrator: decide whether `starting_after` stays an id.
- The orchestrator: record the `milestone-promotions` access failure as an Issue if it has none.
- The orchestrator: this worker's 876 session `agex_01a2b277fa4f73ec97065d9ec070596c` has no task list and was not ended. The 876 tool here is bound to `agex_01a2b269f3317353a3f33197e2a5770e` and refused the update.
