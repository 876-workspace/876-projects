# Hooks as a reminder and failures that are seen

Issues: PROJ-1812, PROJ-1802, PROJ-1817, PROJ-1818, PROJ-1819, PROJ-1804. Report: `reports/04-hooks-as-a-reminder-and-failures-that-are-seen.md`. Follow D03.

## Objective

A hook tells the agent service to look. When no service answers, the hook sends the whole state itself. No failure passes without a trace.

## Scope

- `cli/src/integration`, `cli/src/session-updates.ts`, `cli/src/local-cache.ts`
- `cli/src/daemon/server.ts`, `cli/src/daemon/session-update-flush.ts`, `cli/src/daemon/hook.ts`
- `sdk/src/agent-daemon/protocol.ts`, `sdk/src/agent-session-state.ts`
- `mcp/src/agent-session-tools.ts`

## Current code

- `hook-run.ts:2105-2160`: a session with `tapped` gets no call from its hooks, without end. `taps/runner.ts`, `markSessionTapped`, sets the mark.
- `hook-run.ts:1727-1800` rebuilds the list from `TaskCreate` and `TaskUpdate` in the state file and sends it.
- `hook-run.ts:2007-2046`, `raceHookTimeout`, answers the fallback for every error.
- `hook-run.ts:364-404`, `tolerate876` and `recordHookError`: the line names neither session nor code.
- `session-updates.ts`, `deliver`: a refused update is deleted.
- `hook-run.ts:1015-1038`, `endChild`: one try. `:1393-1410` sends `connected`.
- `local-cache.ts:180-191`, `pruneCached`: `rm` of a folder throws, and the log says "session update flush failed".
- `mcp/src/agent-session-tools.ts:1755-1835`: an update with `tasks`.

## Target design

1. **Call `mirror.look`** on the socket of the service: `{ nativeRef, pid, startTime, agentId? }`, answered at once with `{ following: boolean }`. A hook waits at most `HOOK_DAEMON_WAIT_MS`, 300 ms.
2. **After a tool call** a hook does this and no more: call `mirror.look`. With `following: true` it is done. Otherwise it reads the state with the `ToolSource` of Phase 3 and sends it with `agentSessions.update`, in the same whole form.
3. **Delete** `tapped` with its readers and writer, `applyTaskTool`, `tasks`, `agentTasks` and `forms` of the state file, and the to-do part of `session-updates.ts`. Title, note, stage and identity go on using it.
4. **Log.** One function `reportFailure({ call, session, code, message })` writes a line of JSON to `~/.876/hook-errors.jsonl`, at most 5 MB with one older file. The same failure of a session is written once in ten minutes, with a count. The file `hook-errors.log` in the home folder is no longer written, and setup removes it. `raceHookTimeout` reports before it falls back, a timeout too. The log holds no token, prompt or body.
5. **Notice to the agent.** When the service or the hook was refused for two minutes, the next hook that can add context says once: `876: the live view does not get your updates (<code>). Keep working. The owner sees it as out of date.` Once for each reason and session.
6. **Ends.** `endChild` gives the end to the service, which keeps it in its queue. Without a service it goes to `~/.876/pending-ends/<execution id>.json`, and the next hook or start of the service sends it. "Session not found" and "already ended" remove it, a refusal for lack of rights does not.
7. **`connected`** is sent only when the last status known for the session is `starting` or `pending`.
8. **`projects_session`** shows `todosIgnored` from Phase 2 in one sentence: "Your tool's own list is shown; the list in this call was not used." Its description says that `tasks` is for agents without a list of their own.
9. **Cache.** `pruneCached` passes over folders, and removes those that 876 makes itself (`guidance`) with `recursive`. Its failure has a message of its own.
10. The reminder about an old list (`hook-todos.ts`) reads the time of the last change from the source. Its text stays.

## Tests to write

| Case | Expected |
| --- | --- |
| Service follows | One socket call, no request to the API |
| Service stopped in the middle of a session | The next to-do change reaches the API |
| Service hangs | The hook ends within its time and sends by itself or logs the timeout |
| API refuses | One line with session and code, one notice to the agent, the list goes out again later |
| `end` of a sub-agent fails three times | Sent after that, once |
| A folder of another name in the cache | Stays, and files after it are removed |

## Constraints

- A hook never blocks or fails the tool, and stays within 10 s.
- The hooks for checks (`path-check`, `record-check`) do not change.

## Acceptance criteria

- [ ] `git grep -n "tapped\|applyTaskTool\|agentTasks"` in `cli/src`, `sdk/src` and `mcp/src` finds nothing.
- [ ] Every `catch` in `hook-run.ts` and `session-updates.ts` reports, or a comment says why the failure is expected.
- [ ] The run time of a hook after a tool call is lower than on `main`. The report gives both.

## Verification

The tests of `cli/src/integration` and `mcp`, a chat by hand with the service on and off, and the typecheck of `cli`, `sdk` and `mcp`.

## Already there from Phase 3

Read `reports/03-mirror-of-claude-code-in-the-agent-service.md`.

- `following` is true only for a session that the mirror reads and whose last answer of the server was no refusal. `createMirror` leaves a refused session alone for ten minutes; in that time a hook sends by itself.
- `mirror.look` makes the mirror read that session at its next pass. The send keeps its limit of one request in 5 seconds for a machine.
- The mirror ends sub-agents itself (`mirror/subagent-end.ts`). A hook does it only when no service follows.
- `taps/runner.ts` no longer hands ordinary tool calls of Claude Code to the hooks. Take the other tools out as Phase 5 adds their sources, and leave them where a source is missing.
