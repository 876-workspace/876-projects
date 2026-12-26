# Current activity and observed processes

Issues: PROJ-1083, PROJ-1439. Report: `reports/03-current-activity-and-observed-processes.md`

## Objective

The live view says what an agent does now, and the fleet board lists only processes that exist. Follow D01 and `guidance/01-worker-rules.md`.

## Scope

- `cli/src/integration/hook-run.ts`
- `cli/src/daemon/machine-monitor.ts`
- `cli/src/daemon/observer.ts`
- `apps/api/src/modules/delivery/delivery.machine-repository.ts`
- `apps/api/src/modules/agent-sessions/live-record.mapper.ts`
- `apps/api/src/modules/agent-sessions/agent-session.mapper.ts`

`agent-session.repository.ts` and `execution-request.service.ts` belong to Phase 2, and `agent-session.service.ts` to Phase 4.

## Today

- The end of a turn sends "Waiting for the next prompt" (`hook-run.ts`, near line 1549). `touch` (line 892) then drops every activity for `TOUCH_INTERVAL_MS`, so the tool calls that follow do not replace it when the connection does not coalesce. An orchestrator that worked for three hours showed "Waiting", `currentTool: null`, no files, an `openTurnStartedAt` three hours old, and `endClass: killed` although it never ended.
- A session that has ended keeps its last activity, such as "Editing layout.tsx".
- The daemon sends its process list only when `observedSignature` changed (`machine-monitor.ts`, line 371). The board showed pids 345040, 412523 and 438910 on hz-main long after they ended, while heartbeats arrived. At 18:26 UTC on 2026-12-26 two were still there. The cause is not known. Check these first: `scan()` that fails is swallowed by `.catch(() => null)` and sends nothing for ever; the server ignores a list; `sentSet` marks a list as sent that the server did not store.

## Requirements

1. An activity of another kind than the last one is always sent. The interval limits only repeats of one kind. Waiting after a turn, and the first tool after waiting, both arrive at once.
2. The first tool or prompt after the end of a turn opens a new turn, so `openTurnStartedAt` is the start of the current one.
3. A sign of life after an end class was stored clears it.
4. An ended session has no current activity, tool or files in any answer. Its history stays.
5. When the newest activity signal is older than the freshness limit the live view already uses, the activity is unknown, never waiting.
6. The board's list matches the machine within two heartbeats of a change. Repair the cause you find.
7. A scan that fails twice in a row is in `eight76 daemon status`, and the machine's list is then unknown, not old. An empty list is a valid list.
8. The hook stays inside its time limit and adds no call for each tool use beyond requirement 1.

## Cases to test

| Case | Result |
| --- | --- |
| Turn ends, tool call two seconds later | Activity is the tool |
| Two tool calls of one kind in five seconds | One send |
| Session ended while editing | No current activity |
| Process ends between two scans | Gone from the stored list |
| Last process ends | Empty list stored |
| Scan throws twice | List unknown, daemon status names it |

## Verification

The changed tests, and the typechecks of `cli` and `apps/api`. Do not restart the daemon: the orchestrator checks it live after the release.
