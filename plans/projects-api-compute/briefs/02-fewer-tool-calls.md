# Fewer calls from the command line, hooks and MCP server

Phase 2 · Claude Sonnet, high effort · Issues: PROJ-1206 · Branch: `perf/fewer-tool-calls` from `main` · Report: `plans/projects-api-compute/reports/02-fewer-tool-calls-report.md`

Work in `/root/wt/pc-cli` on the machine `powerhouse`, a checkout of `876-projects`. Do not commit, push, deploy or touch another worktree. Read that repository's `AGENTS.md`. Earlier work on the same subject: `plans/workers-request-efficiency` and `plans/catalog-sync-and-request-volume`. Two other workers share this plan: keep to your own directories. Use at most 4 parallel processes.

## If the work was started before you
An earlier worker may have stopped at its usage limit. Uncommitted changes in this worktree are that worker's, for this Brief. Read them first, keep what is right, and carry on.

## Objective
Our own tools make at least 70% fewer requests to the Projects API for the same work, with nothing the owner sees arriving noticeably later.

## Measured
Six hours of the live API on 2026-12-23, from Workers observability:

| Route | Requests | Processor time | Each |
| --- | --- | --- | --- |
| `GET delivery/agent-sessions/{id}` | 6,208 | 999 s | 161 ms |
| `POST delivery/agent-sessions/{id}/update` | 2,952 | 149 s | 50 ms |
| `POST runtime/events` | 799 | 89 s | 112 ms |
| `GET delivery/fleet` | 619 | 87 s | 140 ms |
| `POST delivery/machines/{id}/heartbeat` | 681 | 67 s | 98 ms |
| `GET delivery/daemon/commands` | 906 | 42 s | 46 ms |
| `GET agent-configuration` | 1,432 | 36 s | 25 ms |
| `POST service-tokens` | 1,677 | 30 s | 18 ms |

The API is hosted on Cloudflare Workers, billed by processor time and requests. On 2026-12-23 the account reached its spending limit and every 876 app stopped.

## Current code
- `cli/src/integration/hook-client.ts` (lines 134, 154, 202, 241) reads a session with `agentSessions.retrieve` during hooks, which run before and after every tool call of an agent. This is the likely source of most of the 6,208 reads: confirm it.
- `cli/src/daemon/heartbeat.ts` `HEARTBEAT_MS` 60 s; `cli/src/daemon/commands.ts` `API_POLL_MS` 5 s; the taps poll each second (`cli/src/daemon/taps`).
- `mcp/src/agent-session-tools.ts`, `handlers.ts` and `delegate-tools.ts` read whole sessions.

## Requirements
1. Count the calls of one hour of an orchestrator with three workers, by caller, with a test harness or by reading the code paths. Put the table in the report.
2. Hooks: keep the session's identity and what the hook needs in a local file per session, refreshed only when a hook changed it, when the server says it changed, or after a stated time. Several hooks running at once must not each ask. A hook stays inside its time limit and still works offline.
3. Send session updates together: at most one update of a session every 15 seconds, the last one always sent, and at once for a stage change, a question, a report or an end.
4. Polling stops when there is nothing to wait for, and backs off to a stated longest interval while a machine is idle. Work given to an idle machine still starts within 10 seconds: say how.
5. Tokens and configuration (`service-tokens`, `agent-configuration`, `runtime-capabilities`) are kept until they expire or change.
6. Where a caller needs only the state of a session, call the route through one helper, so the smaller answer of Phase 1 can be used by changing that helper. Do not depend on Phase 1.
7. A killed process must not leave a stale file that hides a change: test it.

## Tests
A burst of 50 hooks makes at most one read; the last update of a burst arrives; an idle machine picks up a launch in time; a revoked token is not reused; offline hooks.

## Verification
The tests of `cli` and `mcp`, and `tsc --noEmit` in both. The table of calls after the change. Report each command with its exit code.

## Out of scope
`apps/api` (Phase 1), and `cli/src/daemon/run-command.ts`, `resume.ts`, `reparent-command.ts` and the launch options (Phase 3).

## Deliverables
Code, tests and the report.
