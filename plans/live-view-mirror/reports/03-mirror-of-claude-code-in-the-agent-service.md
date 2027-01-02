# Report: Mirror of Claude Code in the agent service

Issues: PROJ-1805, PROJ-1813, PROJ-1801. Brief: `briefs/03-mirror-of-claude-code-in-the-agent-service.md`.

## Read first

1. **Release order: the API before the tools, and no API rollback under new tools.** The heartbeat has a new key, `sessionStates`. An API that does not know it refuses the whole heartbeat, and the fallback that drops unknown keys does not handle a key at the top level (defect 1). The runbook order already is right; its "Going back" section should say that the tools go back first.
2. **One acceptance criterion is not proven.** No run was made with the hooks removed from a real Claude Code. The mirror reads nothing from a hook, but it finds a chat through the pid registry, which hooks or the MCP server write. Sub-agents are bound by hooks only.

No security fault, wrong money or lost data found.

876 tools: `projects_context` timed out twice (12 s). The Brief was read from the plan folder.

## Summary

The agent service lists the Claude Code sessions of its machine, reads each tool record when a file changed, and sends the list until the server confirms the same fingerprint. Fingerprints, activity and model go along in the machine heartbeat. A stopped runtime observer resumes.

## Cause

As the Brief says. One more, found by a database test: recording a heartbeat ends sessions that were not heard of. The states in a heartbeat therefore have to be taken before it is recorded, or a quiet chat is ended by the request that reports it.

## Changes

- New in `cli/src/daemon/mirror`: `sessions.ts`, `mirror.ts`, `subagent-end.ts`, `mirror.test.ts`.
- `sources/claude.ts`: keeps in `~/.876/mirror/<native id>.json` that tasks were read.
- `index.ts` wires the mirror; `status` shows it.
- `taps/runner.ts`: a Claude Code tool call that is not an Agent or session call no longer reaches the hook handler. Other tools are unchanged until Phase 5.
- `taps/attach.ts`, `observer-retry.ts`: the refusal of a stopped observer is not permanent.
- API: `machineHeartbeat` takes `sessionStates`; `registerObserver` resumes a stopped observer.
- Changeset `mirror-of-claude-code.md`.

Files outside the Brief's list: `cli/src/daemon/engine.ts`, `heartbeat.ts`, `machine-monitor.ts`, `commands.ts`, `sdk/src/machines.ts`, `sdk/src/agent-daemon/protocol.ts`, `delivery.machine-service.ts`, `runtime.repository.ts`, tests and `.changeset/`.

## Decisions of my own

- A changed list is sent with its entries at once, not after `todos-needed`: one request for each change instead of two.
- A list seen for the first time does not wait for rest.
- The runtime heartbeat of an observed session is left out only while the server took a mirror report within 3 minutes. Managed workers keep theirs.
- A sub-agent also ends when its own last entry is an answer and its file rested 5 s, besides what its parent says.
- A resumed observer stops the other observers of its session, as a new registration does.
- `folder` and `branch` are not sent: the server does not store them.
- Without a found transcript, `activity` is left out and not sent as null.
- A list the server could not store is held for 60 s, that list alone.
- The activity line of the heavy queue stays a call of its own. The next mirror report can replace it.

## Checks

| Check | Result |
| --- | --- |
| `tsc --noEmit` in `cli`, `sdk`, `apps/api` (through `eight76 heavy`) | Passed |
| `vitest run src/daemon` in `cli` | 1847 passed, 13 failed, 1 skipped |
| The four failing files again with a clean environment | 12 pass. 1 fails: `launch-recipe-builder.test.ts:230` (agy recipe), in code this change does not touch. Not run on the base commit. |
| `vitest run` of `runtime`, `delivery`, `agent-sessions` in `apps/api` | 156 files passed, 35 skipped |
| `session-states.integration.test.ts` on a PostgreSQL made for this phase (port 55603, `delivery_test3`, removed) | 15 passed |
| New daemon and observer tests on the old source | All 6 fail. The mirror tests cover new code. The heartbeat database test failed before the order was corrected. |
| `eslint` on changed files | 3 errors and 5 warnings, all on lines this change did not write |
| `prettier --check` | New files pass. `api.ts`, `commands.ts`, `engine.ts`, `machine-monitor.ts` and its test were unformatted before and were left so. |

The list of a tool against a list by hand is covered by the Phase 2 test "keeps the list of the tool against a list by hand". No hook code reads `todosIgnored`, so the 200 that carries it is a success. No new test.

### Run by hand

The real mirror and the real API on a test database, with one chat and one worker of this machine, read from their own files:

- Worker: 8 to-dos, equal to its list at that moment, source `tool`, model `claude-sonnet-5-6`, effort `high`, activity and list confirmed.
- Chat: no task list; activity confirmed; no model, because its transcript holds only a prompt and an API error (defect 2).
- Requests in 24 s: one `session-states`, two heartbeats.

### Limits

Measured on the host `powerhouse` (not confirmed that this is hz-main), 20 sessions with 24 tasks and a transcript of 3.4 MB each, synthetic sessions over real transcript bytes.

| What | Limit | Measured |
| --- | --- | --- |
| Processor time of one pass over 20 quiet sessions | 20 ms | 17.2 and 18.2 ms (22.1 before the state files were cached) |
| Bytes read for one changed session | 1 MB | at most 273 KB |
| Requests of a quiet machine | none besides the heartbeat | 0 |
| Requests for changed lists | 1 in 5 s | 11 in 60 s of constant change, never closer than 5 s |
| Heartbeat with 20 equal sessions (D07) | 10 ms more | 8.4 ms more (median 33.6 against 25.2 ms); 5 KB of body |

### Requests of one hour with one busy session

Not measured over an hour. From the code: one observed chat loses its 12 runtime heartbeats and the to-do and activity updates that the daemon's transcript reader sent. It gains list requests only when its list changes, at most 720 for the whole machine. The machine heartbeat stays 60. The calls of the hooks stay until Phase 4. Phase 7 has to measure this.

## Not run

Hooks removed from a real Claude Code; an agent service installed on a machine; a restart of a real service; a sub-agent of a real session; `sdk` and `mcp` tests; `check:architecture` and `check:database`; documentation pages.

## Known limitations

- A change of activity or model alone waits for the next heartbeat, up to 60 s (D07).
- The pass has little room under 20 ms.
- Two live adapters for one native session would now take the observer from each other instead of one staying refused.
- `~/.876/mirror` grows by one small file for each session.
- After a restart, a finished sub-agent still named in the state file is ended again; the server refuses and the outbox drops it with a warning.

## Defects noticed

| Where | What is wrong, and what should happen | Who notices | How known |
| --- | --- | --- | --- |
| `cli/src/daemon/api.ts`, `withoutUnrecognizedKeys`, with `apps/api/src/http/result.ts` `rootParam: 'request'` | An unknown key at the top level is answered as `Invalid request: …`, and the function looks for a `request` object and drops nothing. It should drop the key. | Every machine with tools newer than the API | Read, medium. A heartbeat with an unknown key against a test API would settle it. |
| `cli/src/daemon/mirror/sources/claude.ts`, `activityOf` | A synthetic API error entry is skipped, so a chat that stopped on one reads `Thinking` without end. It should read as waiting. | Whoever reads the live view | Ran: a chat idle for 3 days. High. |
| `cli/src/daemon/taps/attach.ts`, `stop` | A stop of the service sends `session.ended` for sessions that go on. | The timeline of a chat after each restart | Read, medium. Not run. |
| `cli/src/daemon/index.ts`, `onObserverGone` | Only the engine's readers register again. An attached chat keeps the dead observer id and its events are dropped. | Telemetry of a chat | Read, medium. |
| `cli` daemon tests (`t3.test.ts`, `engine.test.ts`, `incident-replay`) | 12 tests fail inside a delegated session because they read its environment. | Any worker that runs the suite | Ran. High. |

## Changes at the review

- **A chat that the server ended as lost opens again.** After 15 minutes without a sign the server ends a session, and nothing took that back while the chat went on. `reopenLost` in `session-state.repository.ts` opens it when the machine it is bound to sees its process running. An end that somebody chose, a managed worker and a session with an open successor stay ended.
- The mirror tries a refused session again after ten minutes. Before, one refusal ended its mirror until the process was gone.
- An entry that Claude Code writes itself, for example at a usage limit, ends the turn: the card says waiting and not thinking.
- After a heartbeat that was refused as invalid, the next one goes out without the states.

Checks after that: `cli/src/daemon` in a clean environment 1859 passed, 1 failed (PROJ-1827). API without a database 2109 passed. Full database suite 576 passed, 5 failed: the four of PROJ-1828, and the time limit of PROJ-1832. Typecheck of `cli`, `sdk` and `apps/api`, `check:architecture` and `check:database` passed.

Defect 1 of the list above is not one: `zodIssuePath` names the unknown key itself, and `withoutUnrecognizedKeys` then drops it. The others are PROJ-1833, PROJ-1834 and PROJ-1835; the second was repaired here.
