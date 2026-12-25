# Run and worker states

## Summary

All ten reported states were checked in today's code. Six needed a repair (2, 3, 5, 8, 9, 10), three had the reported cause already repaired (1, 4, 6), and one needed no change (7). Items 1 and 6 got a small change for the part of the requirement that was still missing.

No tests fail because of this change. Seven tests fail the same way on an untouched copy of HEAD, listed under Known limitations.

## Changes

| # | Cause | Change or proof | Test |
| - | ----- | --------------- | ---- |
| 1 | Already repaired by `462579aa5`: closing an Issue no longer ends sessions. The answer did not name those still running. | An Issue update or bulk status change that closes an Issue now returns `runningSessions`. The MCP issue text lists them. | Repair: `agent-session.repository.test.ts`, "never ends work because its issue closed". New: `issue-transitions.test.ts`, "names the sessions still running". |
| 2 | Ending the last root session completed the Run without looking at its Briefs. Hand completion was already blocked by `6a726070b`, with no override and no reopen. | Session end leaves the Run open while a Brief is ready, dispatched or running. `openBriefsReason` completes it anyway and records the reason in the summary. `run.update` to `implementing` reopens a completed Run that has unfinished Briefs, and sets its completed Plan back to active. A second finalization gets its own record names. | `agent-session.service.test.ts` "leaves the Run open while a Brief is ready"; `delivery.finalization-open-tasks.test.ts` "lists open Briefs"; `delivery.test.ts` "reopens a Run". |
| 3 | The handover unpinned the Plan after writing it, and every write is refused while the old completed Run pins it. The existing test was a dry run. A second fault would have handed over a delivered Plan again, because the folder's first Run was checked before the Run that pins the Plan. | The Plan is unpinned before the first write. A Run that pins the Plan is checked first. | `delivery.plan-import.test.ts` 17d. |
| 4 | Already repaired. | No change. The API marks a daemon execution lost after 10 minutes without a heartbeat. The daemon ends dead processes when it starts. Both are in the initial release `096236171`. | `agent-session.repository.test.ts` "reconciles a 10-minute-old heartbeat to lost"; `engine.test.ts` "recovers dead PID registry entries and dead server-live bindings". |
| 5 | A queued execution with a `pending` runtime binding matched no sweep. | Queued for 24 hours with no live parent, no live binding, no execution request and no daemon command: canceled, "never started". Runs on session reads and machine heartbeats. | `delivery.execution-sweep.test.ts` "cancels a day-old queued execution". |
| 6 | Home stopped showing the number in `564ba4135`. The `executions-failed` metric behind the project page and Insights still counted interrupted and out-of-quota sessions. | It counts `failed` and `killed` (not canceled or usage limit), and `interrupted` only when the end reason names a fault. | `statistics.repository.test.ts` "counts what broke". |
| 7 | Already repaired by `f52b470c9`: Home counts with `isActiveAgentSession`, as the live view does. | No change. | `agent-session.service.test.ts` "uses the same liveness projection for the running metric and live tree". |
| 8 | The card always named the orchestrator's own Issue. | Sessions carry `issueDone`. A live card names the open Issue of the live session heard from last, or none. | `adapter.test.ts` "names the Issue of the newest live worker". |
| 9 | The reader skipped only `changedPaths` and `acknowledgements`. Any other stored key still failed the read. | Unknown keys are ignored at any depth. Bad values still fail. | `delivery.serializers.test.ts` "ignores stored keys it does not know". |
| 10 | The notice named the execution but not the Issue or Brief. In a shared folder it said "change count unavailable in shared worktree". | The server adds `issue:` and `brief:` under the daemon's first line, and the Issue to its own exit and lost notices. The daemon says "shared folder" with no number. | `delivery.notices.test.ts` "names the Issue and Brief"; `notices.test.ts`, shared case. |

## Changed files

- `apps/api/src/modules/agent-sessions/`: mapper, repository, service, tree-repository and two tests.
- `apps/api/src/modules/delivery/`: completion, execution-sweep, finalization repository and service, machine-repository, notice-service, plan-import, repository, schemas, serializers, service and their tests.
- `apps/api/src/modules/issues/`: repository, serializers, service and one test.
- `apps/api/src/modules/statistics/`: repository and its test.
- `cli/src/daemon/notices.ts` and its test.
- `mcp/src/`: `format.ts`, `handlers.ts`, `schemas.ts`.
- `sdk/src/`: `types.ts`, `types/agent-sessions.ts`, `metrics/registry/executions.ts`.
- `src/features/agents/presence/adapter.ts` and its test.

## Verification

| Check | Result |
| ----- | ------ |
| `tsc --noEmit`: `apps/api`, `sdk`, `mcp`, `cli`, web root | Passed. `apps/api` ran out of memory at 4 GB and passed at 8 GB. |
| `vitest run` in `apps/api` on delivery, agent-sessions, issues, statistics | 4 Issue tests fail, as on HEAD. 11 other files failed once under machine load and pass with two workers. |
| `vitest run src/features/agents/presence src/features/home` | Passed, 270 tests. |
| `vitest run` in `sdk` | 3 tests fail, as on HEAD. One more failed once under load and passes alone. |
| `vitest run` in `mcp` | 5 failed once under load. Their files pass alone. |
| `vitest run src/daemon` in `cli`; web `features` and `app` pages | Failures under load. After rerunning, each one that remains also fails on the untouched copy. |
| `eslint` on changed files | No errors. Warnings are unused variables that were already there. |
| `pnpm check:instructions`, `docs.check` | Not run. |
| Database integration tests | Not run: they need a database. The new raw SQL (failed metric, tree Issue columns) has not run against Postgres. |

## Deviations

- Edited outside the listed scope: `apps/api/src/modules/statistics/` (item 6), `mcp/src/` (items 1 and 2), `sdk/src/` (items 1, 2, 6 and 8).
- Two existing tests required an unknown stored key to fail the read, which item 9 reverses. One now checks that the key is ignored; the other uses a bad value as its unreadable row.
- `delivery.machine-repository.test.ts` and `agent-session.repository.test.ts` gained one mocked query for the new sweep. `notices.test.ts` expects the new shared-folder words.
- Item 10 is solved mostly in the API, not the daemon, so older daemons get the Issue and Brief too. `worker-file-report.ts` is unchanged.

## Known limitations

- Tests failing on HEAD: `issue-transitions.test.ts` (1), `issues.auto-assignee.test.ts` (1), `issues.test.ts` (2), `knowledge-files.test.ts`, `product.test.ts` and `publication.test.ts` in the SDK (1 each).
- Item 2: completing with a result other than `completed` does not ask for `openBriefsReason`. The command line has no option for it. A reopened Run's Issue stays Done.
- Item 4: stored states change when something reads sessions or a machine sends a heartbeat. No timer does it with no traffic, and daemon executions are marked on session reads.
- Item 6: success rate and the other flow metrics still use the old failure list. `home-data.tsx` still loads the number Home no longer shows.
- Item 10: a folder counts as shared only when the daemon tracks another process in it. Edits by a person or an untracked session there are still counted. The session's `changedPaths` still lists every change in a shared folder.

## Follow-up actions

- Publish the module docs when the delivery merges: the reopen rule, `openBriefsReason` and the never-started sweep.
