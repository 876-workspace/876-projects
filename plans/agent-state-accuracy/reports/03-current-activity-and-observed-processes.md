# Current activity and observed processes: report

Issues: PROJ-1083, PROJ-1439. Nothing is committed. Nothing was checked against a released server or a restarted daemon.

## Summary

The live view now changes activity as soon as its kind changes, closes Claude turns, and shows no current activity for ended or long-silent sessions. The fleet board no longer merges the old process lists of superseded machine rows. A scan that fails twice is in `eight76 daemon status` and makes the machine's list unknown.

## Causes

| Symptom | Cause |
| --- | --- |
| Dead pids stayed on the board (345040, 412523, 438910 on hz-main) | `executionBoard` (`execution-request.service.ts`, the observed-process loop) merged `observedProcesses` from every row of one machine whenever the current row was online. A superseded row keeps its last list for ever. Seen live: `fleet status`, which reads only the current row, did not list the three pids; `fleet board` did. |
| "Waiting" during work | `touch` in `hook-run.ts` throttled by time only, so the tool after a waiting line was dropped for 30 s. It also sent "Waiting for the next prompt" for any unchanged `identity` event, not only a turn end (Antigravity `PreInvocation`, `PostModelSwitch`). |
| Tool after waiting arrived late | The combining client (`session-updates.ts`, `dueAt`), which hooks use in production, held it for 15 s. |
| `openTurnStartedAt` hours old | `claude-transcript.ts` ended a turn only on a `turn_duration` line. None of 5334 transcripts on this machine has one, so a Claude turn never closed. |
| `endClass: killed` on a live session | `resolveEndClass` read the newest `session.ended` event whatever came after it. |
| Ended session kept a tool | `buildRuntimeSummary` did not look at the session state. |

## Changes

- Hook: a change of kind is sent at once, in both the plain and the combining client. "Waiting" is sent only at a turn end.
- Transcript tap: a prompt or an `end_turn` answer closes the turn; the next prompt or tool opens a new one. The turn id is the opening line's `uuid`.
- API: activity older than the 15 minute idle limit (`AGENT_SESSION_IDLE_MS`) is left out. An ended session has no current tool and an empty recent-files list. Runtime events or server writes after `session.ended` clear its end class.
- Board: only a machine row that still reports contributes processes.
- Daemon: an unreadable `/proc` is a failed scan, not an empty list. After two failures the heartbeat sends `processes: null`, the server stores no list, and the status shows the error.

## Outside the Brief's Scope

`execution-request.service.ts` (Phase 2's file, a three line change), `session-updates.ts`, `claude-transcript.ts`, `hook-normalize.ts`, `sdk/src/machines.ts`, `sdk/src/agent-session-state.ts`, their tests, and a changeset.

## Decisions I made

- The file count of an ended session stays as history; only the recent list is emptied.
- A server write within 60 s of `session.ended` counts as part of the ending, not as a sign of life.
- Scan errors show under the existing `machineHeartbeat.error`, so the daemon protocol did not change.

## Checks

| Check | Result |
| --- | --- |
| `pnpm typecheck` in `apps/api` (8 GB heap, after `pnpm generate`) | passed |
| `tsc --noEmit` in `cli` and `sdk` | passed |
| ESLint on changed `cli` and `apps/api` files | 0 errors, 2 warnings on untouched lines |
| API unit tests for agent sessions, execution board and machines | 376 passed, then the mapper file 37 passed with one more test |
| SDK tests related to the changed files | 245 passed |
| Full `cli` suite | 2877 passed, 10 failed. Serial rerun of the failing files: 7 failed |
| `eight76 check --changed` | did not finish: stopped with exit 143 |

The 7 serial failures: 4 in `preflight.test.ts` and 2 in `hook-lineage.test.ts` also fail on an unchanged copy of the branch. `incident-replay` case 7 passed in an earlier serial run with these changes, so it is timing.

In `eight76 check`, the API related tests had 1 timeout in `development-links.github.test.ts` (5828 passed), and its API typecheck ran out of heap at the default size. The plan's worker rules forbid this command and the full suite; the launch prompt asked for the check, and the full suite ran because `cli` is the package named `@876/agent-runtime`.

## Not run

- Database tests and integration tests of `apps/api`.
- Live check of the board, daemon status and live view after release.

## Known limitations

- While a machine's list is unknown, the orphan sweep cannot use it to keep a quiet session open. A session with a fresh binding heartbeat or server activity stays open.
- A daemon newer than the server has its heartbeat refused while it sends `processes: null`. Release the API first.
- Turns already left open in the database are not rewritten. The next turn replaces them.
- What stored `endClass: killed` for the orchestrator in the Brief, and why its tool and files stopped arriving, is not established. The end class is now cleared on the next sign of life.
