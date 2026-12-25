# Sessions moved to another parent

## Summary

A session can now move under a live session of another project in the same organization when the caller has write access to both projects. The fleet board's request row moves in the same transaction, and the daemon takes over the parent the server has, including none. Both parts are covered by unit tests; nothing was checked against a database or a live fleet.

## Changes

### Parent in another project

- `reparent` accepts a parent on another project when the caller may write it. Without that access the answer is `agent-sessions/not-found`, the same as for an unknown id. The check comes before the ended check, so an ended session on a hidden project is not revealed.
- Only the lineage moves. The worker keeps its Run, Issue, project and claims.
- `POST /delivery/delegations`: a `parentExecutionId` on a project other than the Brief's or Issue's, which the caller cannot write, answers `projects/execution-parent-not-found`, as a missing parent does.
- The session list no longer drops a readable worker together with a parent the reader cannot read. The worker stays, keeps `parentId`, and the parent and its title are not returned.
- The `agent-sessions/invalid-parent` message no longer says "in the same project".
- The depth limit, cancel with your own credentials, `eight76 children` and new notices needed no change: they follow `parentExecutionId` and do not compare projects.

### The board follows a changed parent

- A move updates `parentExecutionId` on the open execution request. A session moved to the top level queues under itself.
- `postExecutionRequest` takes the parent from the Execution when it has one, so a daemon that still holds the old parent cannot write it back to the board.
- The daemon takes over the server's parent for running workers, queued launches, entries it tracks after a restart, and on `eight76 children`.

## Changed files

- `apps/api/src/modules/agent-sessions/`: `agent-session.service.ts`, `agent-session.controller.ts`, `agent-session.repository.ts`, `agent-session.service.test.ts`, `agent-session.routes.test.ts`
- `apps/api/src/modules/delivery/delivery.access.ts`
- `apps/api/src/modules/execution-requests/`: `execution-request.service.ts`, `execution-request.service.test.ts`
- `apps/api/src/modules/software/__tests__/review-11-core-access.test.ts`
- `apps/api/src/http/errors.ts`
- `cli/src/daemon/`: `engine.ts`, `engine.test.ts`, `engine-board.test.ts`, `reparent-command.ts` (comment only)

## Verification

The machine's load average was between 11 and 49 during these runs, so the final test runs used longer test and hook timeouts.

| Check | Result |
| --- | --- |
| `apps/api: pnpm exec vitest run src/modules/agent-sessions src/modules/execution-requests src/modules/software/__tests__/review-11-core-access.test.ts src/modules/delivery/__tests__/delivery.independent-delegation.test.ts src/modules/delivery/__tests__/delivery.brief-review-fixes.routes.test.ts --testTimeout=90000 --hookTimeout=90000` | 283 passed, 44 skipped |
| `apps/api: pnpm exec vitest run src/worker.test.ts src/modules/statistics/metric-runners.test.ts src/modules/calendar/__tests__/calendar.test.ts --testTimeout=90000 --hookTimeout=90000` | 94 passed |
| `cli: pnpm exec vitest run` on the 10 test files that import `engine.ts` or `reparent-command.ts`, `--testTimeout=60000 --hookTimeout=60000` | 227 passed |
| `cli: pnpm exec vitest run src/daemon/engine-board.test.ts` after a format fix in it | 16 passed |
| `apps/api: pnpm typecheck` with `--max-old-space-size=4096` | Failed: out of memory |
| `apps/api: pnpm typecheck` with `--max-old-space-size=8192` | Passed |
| `cli: pnpm typecheck` with `--max-old-space-size=4096` | Passed |
| `pnpm exec eslint` on the changed files | 0 errors |
| Prettier on the changed files | The added lines match it; unformatted lines that were already there are unchanged |
| Database integration tests | Not run: skipped without a database |
| `docs.check` | Not run: 876 refused it, the project is outside this session's scope |
| Live move on two machines | Not run |

Two tests in `engine.test.ts` failed intermittently under load and passed in the final run:

- `hasActiveStarts` for a direct child of the daemon also failed once with the original `engine.ts`.
- The OOM report test (PROJ-216) failed in one run with this change, passed with the original `engine.ts`, and passed in the next three runs with this change.

## Deviations

- The Brief asks for the function pull request 574 uses for `launchedBy`. A session has no parent title field for it to fill, so the list leaves the unreadable parent out and keeps its id on the worker.
- Changed beyond the Brief's file list: `delivery.access.ts` (the launch guard), `errors.ts` (the message) and `review-11-core-access.test.ts`.
- One existing expectation changed: a move across projects without access now answers `agent-sessions/not-found`, not `invalid-parent`. The route test now expects the access check to be passed with `parentId`.

## Known limitations

- Reading one session (`GET /delivery/agent-sessions/:id`) checks only that session's project. Someone who can read only the parent's project sees the titles and details of its workers on other projects. The list filters them; this read does not. Filtering it would also hide them from an orchestrator whose token is limited to its own project.
- From reading the code, not tested: a delegation token stops refreshing after its worker moves to another parent, because `refreshDelegationToken` requires the creator to still be the parent. This was already so for a move within one project.
- A delegated orchestrator token cannot end or recover a moved worker that runs on another Run.
- The daemon reads the new parent within 2 minutes for workers and queued launches. An unmanaged session with no parent or Brief waits for the 10-minute reconcile, or for `eight76 children` on its new parent. The API's board is right at once.
- Notices already sent stay with the old parent.

## Follow-up actions

- Decide whether the single-session read should filter workers by the reader's projects.
- Let a token refresh survive a move.
- Run `docs.check` on the changed paths from a session with access, and the database integration tests.
