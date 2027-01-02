# Mirror of Claude Code in the agent service

Issues: PROJ-1805, PROJ-1813, PROJ-1801. Report: `reports/03-mirror-of-claude-code-in-the-agent-service.md`. Follow D01 and D03.

## Objective

The agent service makes the state in 876 equal to the record of Claude Code, for chats and for launched workers, without depending on any single event.

## Scope

- `cli/src/daemon`: new folder `mirror`, `index.ts`, `api.ts`, `taps/attach.ts`, `taps/runner.ts`, `taps/observer-retry.ts`, `session-artifacts.ts`
- `apps/api/src/modules/runtime/runtime.observer.service.ts` for PROJ-1801

## Current code

- `cli/src/daemon/index.ts:406` makes the attacher, which follows chats of Claude and Codex from the end of their file (`attach.ts`, `initialOffset: fileStat.size`).
- `~/.876/pids/<pid>.json` holds pid, start time, native id, `executionId` and `configDir` of each session. `~/.876/sessions/<native id>.json` holds `sessionId` and `children`.
- `cli/src/daemon/api.ts:440-607` shows calls with the token of the machine.
- `hook-activity.ts`, `deriveToolActivity`: the words for an activity and the rule about what may leave the machine.
- `runtime.observer.service.ts:268-277` refuses an observer that has stopped. `attach.ts`, `ensureObserver`, keeps that as permanent in `permanentFailedSids`.

## What Claude Code writes

Seen on hz-main with version 2.1.358 on 2027-01-02:

- `<config folder>/tasks/<session id>/<n>.json`: `{ id, subject, description, status, blocks, blockedBy }`, status `pending`, `in_progress` or `completed`. A deleted task has no file. `.lock` and `.highwatermark` are not tasks. The folder stays after the session.
- `<config folder>/projects/<folder>/<session id>.jsonl`, and `<session id>/subagents/agent-<id>.jsonl` for each sub-agent.
- The task tools are off for newer models without `CLAUDE_CODE_ENABLE_TODO_TOOLS=1`. An older setting uses `TodoWrite`, whose whole list stands in the transcript and not in `tasks`.
- None of 12 sub-agents read had called a task tool. 29 of 30 sent their list with `projects_session`.

## Target design

1. **Source interface** in `mirror/source.ts`. Phase 5 adds the other tools to it.

   ```ts
   export type TodosReading =
     | { kind: 'read'; todos: ReportedTodo[] }
     | { kind: 'absent' }                     // the tool keeps none for this session
     | { kind: 'unreadable'; reason: string }
   export type ToolState = {
     todos: TodosReading
     activity: { text: string; kind: AgentActivityKind; at: number } | null
     model?: string; effort?: string; folder?: string; branch?: string
   }
   export interface ToolSource {
     harness: HookHarness
     /** Files or folders whose time tells that something changed. */
     places(session: MirroredSession): Promise<string[]>
     read(session: MirroredSession, before: ToolState | null): Promise<ToolState>
   }
   ```

2. **Sessions.** `mirror/sessions.ts` lists what runs on this machine: the pid registry checked against `/proc` with pid and start time, the managed workers of the engine, and the sub-agents in `children` of each state file. Every session with an `executionId` is mirrored, also one started by T3 and one that a stream reader follows.
3. **Loop** in `mirror/mirror.ts`, one for the service:
   - Every 2 s: `stat` of the places of each session. Read a source only when a time or size changed, or a hook asked for it (Phase 4, `mirror.look` on the socket).
   - A changed state goes out after 1 s of rest and at the latest 5 s after the first change.
   - Every 60 s: the fingerprints and activity of every open session go along in the heartbeat of the machine (D07), not in a request of their own. Without an open session nothing is added.
   - `todos-needed` leads to a request with `items` at once. `refused` with `session-ended` or `not-found` stops the mirror of that session. `not-on-this-machine` sends the binding again through the present `bind` operation, once in ten minutes, and is logged.
   - A failed request is tried again after 2, 4, 8 up to 60 s. Nothing is queued: each try sends the present state.
   - Each refusal and failure is logged with session, call and error code, once for each new reason, and is kept in memory for `daemon status`.
4. **Claude source** `mirror/sources/claude.ts`:
   - List: all files `^\d+\.json$` in the folder of tasks, ordered by number, `key` = `id`. One file that cannot be parsed is read again after 100 ms and then makes the whole list unreadable. A missing folder or one without task files is absent, unless the service read tasks there before: then the list is empty.
   - When the folder is absent, the last `TodoWrite` in the transcript is the list. Look for it from the end of the file, in blocks of 256 KB, at most 8 MB, and remember the place.
   - Activity, model and effort: the last entries of the transcript, at most 256 KB from its end. The last `tool_use` gives the activity through `deriveToolActivity`. An answer that ended the turn gives kind `waiting`.
   - A sub-agent uses its own transcript. Its list is absent unless its transcript has a list tool.
   - Status `completed` becomes `done`. Any other unknown status makes the list unreadable, with the status as the reason.
5. **End of a sub-agent.** The mirror sees it in the transcript of the parent: the result of the `Agent` call, or the last entry of a background one. It ends the child through the durable queue `Outbox` (`end-session`), which tries again. Phase 4 takes the call out of the hook.
6. **Observer after a restart.** The server resumes a stopped observer for the same native session, tool, adapter and project: `stoppedAt` is cleared and a new credential is given. The service forgets `permanentFailedSids` for that error. An observer that names another project stays refused.
7. The attacher and the stream readers keep runtime events (tools, files, tokens). They no longer call `handleHook` for to-dos and activity. `tapped` stays until Phase 4 takes it out.

## Limits

| What | At most |
| --- | --- |
| Work of one pass over 20 quiet sessions | 20 ms of processor time |
| Bytes read for one changed session | 1 MB, except the one search for `TodoWrite` |
| Requests of a quiet machine | None besides the heartbeat it sends today |
| Requests for changed lists | 1 in 5 s for the whole machine |

## Tests to write

Real files in a temporary folder and a small fake server; no fake of the file system.

| Case | Expected |
| --- | --- |
| Create, change, rename and delete a task | The server holds the same list within 5 s |
| Service stopped, three changes, service started | The same list after the first pass |
| Server answers 503 for a while, then works | One send of the present list |
| Server loses its fingerprint | `todos-needed`, then equal |
| A task file is half written | No change of the list, and equal after it is whole |
| All tasks done, then the folder is emptied | The finished list stays |
| Two sessions in one folder of the project | Each its own list |
| A pid used again by another process | Not mirrored |
| Sub-agent ends while the server is away | Ended after the server is back |
| Restart of the service | The observer is resumed and a later event arrives |

## Acceptance criteria

- [ ] With every hook removed from the settings, the list, the activity and the model of a chat arrive.
- [ ] The report gives the measured numbers for the table of limits on hz-main.
- [ ] No description, prompt or file content is in a request. A test reads the body.

## Verification

The tests of `cli/src/daemon` and `runtime`, a run by hand on a test server with one chat and one worker, and the typecheck of `cli`, `sdk` and `apps/api`.

## Already there from Phase 3a

`sdk/src/session-states.ts`, `mirror/source.ts` and `mirror/sources/claude.ts` exist with their tests. Steps 1 and 4 are done.

- Give the state object that `read` returned back as `before`, not a copy. The memory of the source hangs on that object.
- That memory ends with the service. After a restart, a folder whose tasks are gone reads as absent and not as empty. Keep `readTasks` for each session in `~/.876/mirror/<native id>.json`, or ask the server whether it holds a list of the tool, and test it.
- `machineHeartbeat` in `delivery.machine-service.ts` gets an optional `sessionStates`, handled by the same function as the route of Phase 2, and answers with its result. Follow D07. Remove the activity lines and the heartbeats of observed sessions. The held updates of to-dos stay until Phase 4. The report compares the requests of one hour with one busy session before and after.
- This phase is released before Phase 4 (D08), so the hooks go on sending lists beside the mirror. Test that a list from a hook, which the server takes as one by hand, never changes the list of a session whose source is `tool`, and that `todosIgnored` in the answer is no failure for the hook.

## Already there from Phase 2

Read `reports/02-state-reported-and-confirmed-by-the-machine.md`. What it asks of this phase:

- Calls of a session no longer count as a sign of its process. Your report with `process: 'running'` is the only one for a chat that the service did not start. Test that a chat which is quiet for 30 minutes stays running.
- Send `activity` each time, as a line or as `null`. An absent one confirms nothing.
- The server forgets a fingerprint when anything else changes a to-do, and then answers `todos-needed`. Do not take that for a fault.
- A request with lists holds at most 4 MB. Split a larger one.
