# Gaps from the tool to the card

## Scope

The way of a to-do, an activity, an Issue and a state from the agent tool to the live view, on hz-main and powerhouse, on 2027-01-02. Code at `1fd8c450e`, with no later change in these files at `16cdf90f9`.

## Method

The card of `agex_01a2d39a1cb37278b01ffbef083274b8` was compared with the files of its tool, its processes and the answers of its orchestrator. Each step between them was then read in the code. Two calls were made to the live API: one read and one empty update for each of two sessions.

## Findings

| # | Step | Gap | Severity | State | Issue | Phase |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Server, rights | A session on a Run without a person is refused everything | Urgent | Confirmed by a call | PROJ-1710 | 1 |
| 2 | Server, rights | A session on a Run of another person gets that person's rights | High | Read | PROJ-1710 | 1 |
| 3 | Server, launch | A launch moves the orchestrator to the worker's Issue for good | High | Confirmed | PROJ-1803 | 1 |
| 4 | Server, state | A session ends in the view when its Run closes | Medium | Read | PROJ-1809 | 1 |
| 5 | Server, start | A start with an Issue can leave a second session | High | Seen 2026-12-28 | PROJ-1511 | 1 |
| 6 | Server, activity | A refused call counts as activity and as a heartbeat of the process | High | Confirmed in effect | PROJ-1808 | 2 |
| 7 | Server, to-dos | One entry in progress at most | Medium | Read, case seen | PROJ-1810 | 2 |
| 8 | Server, to-dos | Entries recognized by title only | Low | Read | PROJ-1811 | 2 |
| 9 | Server, contract | No time of confirmation and no comparison | Urgent | Confirmed | PROJ-1820 | 2 |
| 10 | Service | Reads from the end of the file, so a restart loses changes | High | Read | PROJ-1813 | 3 |
| 11 | Service | Its observer is refused after its own restart | High | Confirmed in the log | PROJ-1801 | 3 |
| 12 | Whole way | Single events in place of a comparison of states | Urgent | Confirmed | PROJ-1805 | 3 |
| 13 | Hooks | Silent without end once the service follows a session | High | Read | PROJ-1812 | 4 |
| 14 | Hooks | Refusals dropped without a trace | High | Confirmed | PROJ-1802 | 4 |
| 15 | Hooks, MCP | Three senders replace each other's list | Medium | Seen in part | PROJ-1817 | 4 |
| 16 | Hooks | The end of a sub-agent is sent once | High | Confirmed | PROJ-1818 | 4 |
| 17 | Hooks | Refused `connected` every hour hides other errors | Low | Confirmed | PROJ-1819 | 4 |
| 18 | Service | Clean-up of the cache stops at a folder | Low | Confirmed | PROJ-1804 | 4 |
| 19 | Codex | Its plan tool is off, so there is no list | High | Confirmed | PROJ-1814 | 5 |
| 20 | Codex | Setup installs no hooks | Low | Seen 2027-01-01 | PROJ-1664 | 5 |
| 21 | Grok | Its list is called unsupported and has no reader | Medium | Confirmed | PROJ-1815 | 5 |
| 22 | Antigravity | A list written as text is skipped | Medium | Read, form seen in the transcript | PROJ-1816 | 5 |
| 23 | Workers | Headless agents without steps | Medium | Seen 2026-12-30, cause open | PROJ-1540 | 5 |
| 24 | Card | `synced` and the old activity are shown whatever their age | High | Confirmed | PROJ-1806 | 6 |
| 25 | Release | No test runs the whole way | High | Confirmed | PROJ-1821 | 7 |

## Evidence

- Gap 1: the read and the empty update of the session above, with the key of the machine, answered `agent-sessions/not-found`. The same two calls for a session on a Run with a person succeeded. `createdByUserId` of `imprun_01a2d3a0892b70988c41cb1ed91281da` is null. The first report of PROJ-1710 was on `imprun_01a2d15ae1cf7576a8cc0aca171bca06`, also null.
- Gap 3: the orchestrator never started or moved its session. It was without an Issue at 23:36 UTC and on UI-17 after its first launch at 23:40.
- Gap 11: `daemon.log` at 00:47 and 02:07 UTC, a minute after two restarts for a new build.
- Gap 14: no line about to-dos of this session in `/root/hook-errors.log` in 16 hours.
- Gap 19: about 160 session files of both machines hold no call of `update_plan`.
- The state file of the session and the files of its tool were equal, 24 of 24. Reading was never the fault.

## Checked and found right

- The feed of changes includes removed to-dos, because each update also moves the time of the session.
- The browser asks every 15 seconds and reads the whole list again every ten minutes.

## Known limitations

Whether all 155 refused updates in the log have the cause of gap 1 is not confirmed, because the lines name no session. Findings marked "Read" were not reproduced; each Brief asks for a failing test first.
