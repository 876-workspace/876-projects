# Session reads without whole Run trees

Issue: PROJ-1210. Branch: `perf/projects-api-load-follow-ups-02-session-reads` from `perf/projects-api-load-follow-ups`. Start now; do not wait for PROJ-1206. Report: `plans/projects-api-load-follow-ups/reports/02-session-reads-without-run-trees.md`. Read `plan.md` first.

## Objective

Make the session list, start and fleet reads cost what they return, not the size of the Run. Leave the single read (`GET /delivery/agent-sessions/:id`, `retrieve()`) alone: PROJ-1206 is rewriting it on `perf/api-session-reads`.

| Route | Calls/day | CPU-s | ms/call |
| --- | --- | --- | --- |
| `GET /delivery/agent-sessions` | 409 | 279 | 683 |
| `GET /delivery/fleet` | 2,401 | 278 | 116 |
| `POST /delivery/agent-sessions` (start) | 68 | 49 | 719 |

## Overlap with PROJ-1206

PROJ-1206 is changing `retrieve()`, `agent-session.mapper.ts` and the single-read schemas at the same time. Keep your changes inside `list()`, `start()`, the fleet handler and new helpers; do not reformat or move code you do not need to change, so the two branches merge cleanly. If `origin/main` gains PROJ-1206 while you work, merge it in.

## Current code (before PROJ-1206)

- `mapped()` (`agent-session.service.ts`, about line 442): `repository.listRun()` (`agent-session.repository.ts`, about line 110) loads every execution in the Run; `treeWithReports()` adds reports; `telemetryLostExecutions()` loads runtime bindings; `findSession()` returns one node. `retrieve()` and `start()` (about line 1483) return it.
- `list()` (about line 2766): `repository.list()` then `repository.withAncestors()` (about line 311).
- Fleet: `GET /delivery/fleet` in `apps/api/src/modules/delivery/delivery.routes.ts` (about line 129), `machines.fleet`.

## Requirements

1. Query-count and timing tests with a Run of 300 executions over 3 levels, using `apps/api/src/db/query-count.ts`; record before numbers per route.
2. **Shared loader:** add a helper that loads one session, its direct children and its ancestor chain, with reports and bindings for those rows only. Use it for start; do not switch `retrieve()` to it.
3. **Start:** return the single read instead of the whole tree.
4. **List:** bound every query, compute counts and rollups in SQL, load reports and bindings only for returned rows.
5. **Fleet:** remove per-machine and per-session N+1 queries.
6. Every response keeps its shape and values: an equality test runs old against new on the same fixture before you delete the old path.
7. Targets: start at most 6 queries and constant in Run size; list and fleet at most 8 queries.

## Constraints

- Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.
- No compatibility paths; no migrations (report a missing index instead).
- Do not change the status view, ETag handling or write paths from PROJ-1206 except to reuse them.

## Verification

In `apps/api`: `npx vitest run` on the agent-session, delivery and new test files, then `NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit`. Report each command with its result.

## Deliverables

Conventional commits, a pull request into `perf/projects-api-load-follow-ups`, and the report (Summary, Changes, Changed files, Verification table, Deviations, Known limitations, Follow-up actions) with query counts before and after per route.
