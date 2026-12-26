# Live record contract written

## Summary

The SDK now defines the live records, their limits and expandable paths, and reads them through `projects.live`. All of the Brief is done. The changed tests and the typecheck of `@876/projects` pass. `pnpm check:instructions` was not run, because this repository has no such script. Nothing is committed.

## Changes

- `sdk/src/types/live-records.ts` holds the record and query types, `LIVE_STATES`, `LIVE_LIMITS`, `LIVE_SIZES`, `LIVE_TEXT`, `LIVE_CURSOR_MAX_AGE_SECONDS`, `liveText`, the two lists of paths and `parseLiveExpand`. It imports types only and is exported from the SDK root and from `contracts`.
- `projects.live` has `orchestrators.list`, `orchestrators.retrieve`, `orchestrators.agents`, `agents.retrieve`, `agents.todos` and `changes`.
- Parsing accepts new fields and new enum values. In `changes`, `deleted: true` is read first, then `object`, and a record with an unknown `object` is kept as it is. A known kind with a wrong shape refuses the answer.
- A list in a query is sent as `key[]`, once for each value. An empty list adds nothing.
- `LiveScope` moved to the new file and `live-view.ts` re-exports it.
- `.agents/rules/express-api.md` names the snake_case exception for `/delivery/live`, after the camelCase rules.

## Changed files

- `sdk/src/types/live-records.ts` (new)
- `sdk/src/resources/live.ts` and `live.test.ts` (new)
- `sdk/src/http.ts`, `http.test.ts`
- `sdk/src/client.ts`, `index.ts`, `contracts.ts`, `live-view.ts`
- `.agents/rules/express-api.md`
- `.changeset/live-record-contract.md`

## Verification

| Check | Result |
| --- | --- |
| `pnpm --filter @876/projects exec vitest run` with `src/resources/live.test.ts`, `src/http.test.ts`, `src/client.test.ts`, `src/boundaries.test.ts` and `src/live-view.test.ts` | 50 passed |
| `NODE_OPTIONS=--max-old-space-size=3584 pnpm --filter @876/projects typecheck` | No errors. With the default heap, `tsc` ran out of memory on hz-main |
| ESLint on the changed source files, except `index.ts` and `contracts.ts` | No errors |
| `pnpm check:instructions` | Not run: the script does not exist in the root `package.json` |
| API, web, command line and MCP typechecks | Not run: no caller is in this phase |

## Deviations

- The query types (`ListLiveOrchestratorsQuery`, `RetrieveLiveRecordQuery`, `ListLiveAgentsQuery`, `ListLiveTodosQuery`, `ListLiveChangesQuery`) are in the types file, so later phases can import them.
- Every `agents.data.*` path also expands `agents`. The Brief names only `agents.data.todos`.
- `ClientQuery` is a new named type in `http.ts` for the three places that take a query.
- `agentSessions` is at line 139 of `client.ts`, not 134. `live` is beside it.

## Known limitations

- The second query builder in `sdk/src/shared/core/client/request.ts` still takes one value for each key. The Projects client does not use it for these requests.
- `http.test.ts` was not Prettier-formatted before this change, so only the added lines were written and the file was not reformatted.
- The 876 tools in this worker write to the orchestrator's session only. One `projects_session` update replaced the orchestrator's stage and task list with this worker's. The stage is back to `planning` and the task list is empty, as it appeared to be before; if the orchestrator had a list, it has to send it again. This worker's own session has no todo list, and it was not ended.

## Follow-up actions

- The orchestrator: check the task list of session `agex_01a2b269f3317353a3f33197e2a5770e`, and end session `agex_01a2b27039cb71e4bb41cb69c71fadd3` if it does not end on its own.
