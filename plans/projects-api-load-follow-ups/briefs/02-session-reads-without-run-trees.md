# Session reads without whole Run trees

Issue: PROJ-1210. Branch: `perf/projects-api-load-follow-ups-02-session-reads` from `perf/projects-api-load-follow-ups`, **after PROJ-1206 is merged into `main`**: first merge `origin/main` into the integration branch. Report: `plans/projects-api-load-follow-ups/reports/02-session-reads-without-run-trees.md`. Read `plan.md` first.

## Objective

Make the session list, start, fleet and (if still needed) single reads cost what they return, not the size of the Run.

| Route | Calls/day | CPU-s | ms/call |
| --- | --- | --- | --- |
| `GET /delivery/agent-sessions` | 409 | 279 | 683 |
| `GET /delivery/fleet` | 2,401 | 278 | 116 |
| `POST /delivery/agent-sessions` (start) | 68 | 49 | 719 |
| `GET /delivery/agent-sessions/:id` | 28,584 | 4,256 | 149 (before PROJ-1206) |

## First: what PROJ-1206 already did

Read `plans/projects-api-compute/reports/01-session-reads-report.md` and its merged diff (`git log --merges origin/main -- apps/api/src/modules/agent-sessions`). List in your report which of the requirements below it already covers, and do only the rest.

## Current code (before PROJ-1206)

- `mapped()` (`agent-session.service.ts`, about line 442): `repository.listRun()` (`agent-session.repository.ts`, about line 110) loads every execution in the Run; `treeWithReports()` adds reports; `telemetryLostExecutions()` loads runtime bindings; `findSession()` returns one node. `retrieve()` and `start()` (about line 1483) return it.
- `list()` (about line 2766): `repository.list()` then `repository.withAncestors()` (about line 311).
- Fleet: `GET /delivery/fleet` in `apps/api/src/modules/delivery/delivery.routes.ts` (about line 129), `machines.fleet`.

## Requirements

1. Query-count and timing tests with a Run of 300 executions over 3 levels, using `apps/api/src/db/query-count.ts`; record before numbers per route.
2. **Single read** (only if PROJ-1206 left it loading the Run): load the session, its direct children and its ancestor chain, with reports and bindings for those rows only.
3. **Start:** return the single read instead of the whole tree.
4. **List:** bound every query, compute counts and rollups in SQL, load reports and bindings only for returned rows.
5. **Fleet:** remove per-machine and per-session N+1 queries.
6. Every response keeps its shape and values: an equality test runs old against new on the same fixture before you delete the old path.
7. Targets: single read at most 6 queries and constant in Run size; list and fleet at most 8 queries.

## Constraints

- Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.
- No compatibility paths; no migrations (report a missing index instead).
- Do not change the status view, ETag handling or write paths from PROJ-1206 except to reuse them.

## Verification

In `apps/api`: `npx vitest run` on the agent-session, delivery and new test files, then `NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit`. Report each command with its result.

## Deliverables

Conventional commits, a pull request into `perf/projects-api-load-follow-ups`, and the report (Summary, Changes, Changed files, Verification table, Deviations, Known limitations, Follow-up actions) with query counts before and after per route.
