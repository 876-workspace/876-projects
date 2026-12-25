# Calls while 876 is slow or unavailable

## Summary

An MCP call now has a limit by its effect: 12 seconds for a read, 25 for a write, 25 plus 2 per extra item for a batch, and today's 50 seconds for the named long operations. After two failures in a row the MCP server answers at once for 60 seconds with `mcp/projects-unavailable` and tells the agent to carry on, then lets one trial call decide. Hooks skip the network for 60 seconds after one of them could not reach the API, and keep their update. The daemon warns about an offline launch it cannot sync once and then daily, and closes it as lost after 7 days.

## Changes

### 1. Time limits per kind of call

- `mcp/src/request-guard.ts`: `toolTimeoutMs(call)` gives `projects_read`, `projects_context` and `projects_describe` 12 s, `projects_write` and `projects_session` 25 s, and `projects_workflow` 25 s except the workflows in `LONG_OPERATION_TIMEOUT_MS`. That table keeps the 50 s every tool had before (the MCP reply deadline) for `delegate.wait`, `plan.import`, `plan.reconcile`, `plan.supersede`, `plan_artifact.publish`, `run.complete`, `docs.write`, `docs.check`, `docs.init`, `github_issue.publish`, `release.prepare`, `code.reconcile`, `development.reconcile`, `review.machine_scan`, `software.structural_seed` and `capture.develop_into_plan`. `PROJECTS_MCP_TOOL_TIMEOUT_MS` still overrides everything.
- A batch write of n items gets 25 s plus 2 s for each item after the first. `projects_write` records its progress with `setCallProgress`; when the limit is reached the answer lists the items that finished, the item in progress as "may have been saved" and the items not started.
- The gateway passes the tool, its workflow, its item count and the API address to the guard (`mcp/src/gateway/index.ts`).
- SDK retries stay within the tool's limit: the guard aborts the call's signal at the limit, and the MCP fetch is bound to it, so the SDK stops retrying. No SDK file had to change.

### 2. Pause after repeated failures

- `createApiAvailability` keeps the open, paused and trial states per API address. Two failures in a row pause it for 60 s; then one trial call goes through while the others answer at once; success opens it, failure pauses another 60 s.
- Only a timeout of the call, a network error or status 502, 503 or 504 counts as a failure. The MCP fetch (`mcp/src/server.ts`) records each API answer with `noteApiOutcome`; any other answer, refusals and missing records included, resets the count. `projects_describe` is never paused, and `delegate.wait` neither counts nor is paused.
- While paused the answer is `mcp/projects-unavailable`, not retryable, with the text of the Brief and the time of the next try.
- The HTTP server shares the process-wide guard, so its state is per API address and holds no request data.

### 3. Hooks

- New `cli/src/integration/hook-pause.ts`: `pausingFetch` keeps a file in `<daemon folder>/hook-pause/`. When a hook could not reach the API (network error, timeout, 502, 503 or 504), later hooks skip the network for 60 s and fail at once; an answer from the server clears the file. The hook client wraps its fetch with it when it has the machine's files, so the update stays pending in the existing shared update file and goes out with the next hook after the pause.
- Hooks that must block, such as the record check, use no network and are unchanged.

### 4. Offline launches

- `syncOfflineExecutions` takes `background: true` from the daemon tick. Then a failed sync warns when the execution is found and once a day after that (`warnedAt`), and after 7 days closes it as lost in the local store (`lostAt`) with one last line naming `eight76 offline sync <id> --parent <executionId>`. Its files are kept, and the daemon no longer tries it. `eight76 offline sync` run by hand still says what failed every time and retries a lost one.

## Changed files

- `mcp/src/request-guard.ts`, `request-guard.test.ts`, `server.ts`, `gateway/index.ts`, `gateway/write.ts`, `gateway/write.test.ts`
- `cli/src/integration/hook-pause.ts` (new), `hook-client.ts`, `hook-requests.test.ts`
- `cli/src/daemon/offline-executions.ts`, `offline-executions.test.ts` (new), `index.ts`

## Verification

| Check | Result |
| --- | --- |
| `mcp: pnpm exec vitest run` | 1045 passed |
| `mcp: pnpm exec vitest run src/request-guard.test.ts src/gateway/write.test.ts` | 43 passed (each row of both tables, a batch cut short, two API addresses, fake timers) |
| `mcp: pnpm typecheck` | passed |
| `cli: pnpm exec vitest run src/integration/hook-requests.test.ts` | 6 passed, including a hook that skips the network |
| `cli: pnpm exec vitest run src/daemon/offline-executions.test.ts` | 2 passed |
| `cli: pnpm exec vitest run src/daemon/offline-launch.test.ts` | 16 passed, 5 failed; the same 5 fail on main |
| `cli: pnpm exec vitest run` (whole suite) | 42 failed, 2584 passed; the same set as main |
| `cli: pnpm typecheck` | passed |
| `sdk: pnpm typecheck` | passed (no SDK file changed) |

Existing tests whose expectation changed:

- `mcp/src/request-guard.test.ts` "reads the limit from PROJECTS_MCP_TOOL_TIMEOUT_MS" expected 50000 for every call; it is replaced by a table of limits by kind of call, each with the override.

## Deviations

- The long operations are given today's deadline (50 s), because before this phase every tool had that one limit; no operation had a longer one at the MCP layer.
- Hooks share one pause per API address and organization, not per session: the session's reads go out without its id, and an API that one session cannot reach is down for the others on the machine too.
- `delegate.wait` is the only call that waits on purpose. The other long operations still count as failures when they time out, because their slowness does say something about the API.
- The scope listed `sdk/src/request-timeout.ts`, `sdk/src/http.ts`, `sdk/src/agent-tools/tool-timeout.ts`, `mcp/src/http.ts` and `mcp/src/format.ts`; none needed a change.

## Known limitations

- A trial call that needs no API (for example one refused before any request) leaves the pause as it is; the next call after it becomes the trial.
- The pause message gives the time in the MCP process's local time zone.
