# Cheap session reads in the API

Phase 1 · Claude Sonnet, high effort · Issues: PROJ-1206 · Branch: `perf/api-session-reads` from `main` · Report: `plans/projects-api-compute/reports/01-session-reads-report.md`

Work in `/root/wt/pc-api` on the machine `powerhouse`, a checkout of `876-projects`. Do not commit, push, deploy or touch another worktree. Read that repository's `AGENTS.md`. Earlier work on the same subject: `plans/workers-request-efficiency` and `plans/catalog-sync-and-request-volume`. Two other workers share this plan: keep to your own directories. Use at most 4 parallel processes.

## If the work was started before you
An earlier worker may have stopped at its usage limit. Uncommitted changes in this worktree are that worker's, for this Brief. Read them first, keep what is right, and carry on.

## Objective
The same answers for at least 70% less processor time on the routes below, without a change for callers that need the whole session.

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
- `apps/api/src/modules/agent-sessions/agent-session.routes.ts` (around line 126), its service and repository. The answer holds the run steps, every task, milestones, attempts, stage history and activity.
- `apps/api/src/modules/delivery/delivery.worker-authorization.ts` (around line 332): the authorization of that route, which may read the session again.
- Heartbeat, fleet and runtime event handlers in the same API.

## Requirements
1. Measure first, on a local PostgreSQL with realistic sizes: statements, rows, bytes answered and processor time for each route. Put the table in the report. Say where the 161 ms goes: queries, validation of the answer, serialization, authorization or start-up.
2. Correct the largest causes. Expect some of these and check each: the same row read several times in one request; the whole answer validated by Zod on the way out; parts loaded that no polling caller reads; list queries without a limit.
3. Add a small answer for callers that only need state: a `fields` or `view=status` choice on the existing route, with identity, parent, state, status, stage, current task, last activity and a revision. Do not add a second route for the same record. Phase 2 uses it.
4. Support a conditional read: `ETag` from the revision and `304` without loading the rest.
5. Session updates, heartbeats and runtime events write only when something changed, and combine several events of one request into one write where they are separate today. A heartbeat must still show a machine or session as lost at the same moment as today.
6. Authorization is the same for every caller and route. A worker still reads only what it may read; test it.
7. No version field, alias or compatibility path.

## Tests
The small answer and `304`; a session of another organization; a worker that may not read the session; an unchanged heartbeat writes nothing and still counts as alive; two updates at once.

## Verification
The tests of the modules you changed, `NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit` in `apps/api`, and the same measurement after the change. Report each command with its exit code.

## Out of scope
`cli`, `mcp` and `src` (Phases 2 and 3).

## Deliverables
Code, tests, a migration only if an index is needed (created without locking a table in use), and the report with the numbers before and after.
