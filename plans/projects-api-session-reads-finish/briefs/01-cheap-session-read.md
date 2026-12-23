# Cheap agent session read

Issue: PROJ-1213. Branch: `perf/session-reads-finish-01-session-read` from `perf/session-reads-finish`. Report: `plans/projects-api-session-reads-finish/reports/01-cheap-session-read.md`. Read `plan.md`, D01 and D02 first.

## Objective

The single agent session read and the liveness writes cost at least 70% less CPU, with the same answers for callers that need the whole session.

| Route | Calls/day | CPU-s | ms/call |
| --- | --- | --- | --- |
| `GET /delivery/agent-sessions/:id` | 28,584 | 4,256 | 149 |
| `POST /delivery/agent-sessions/:id/update` | 11,452 | 553 | 48 |
| `POST /runtime/events` | 2,883 | 266 | 92 |
| `POST /delivery/machines/:m/heartbeat` | 2,852 | 232 | 81 |
| `POST /delivery/executions/:id/runtime-update` | 2,973 | 192 | 65 |

## Start from

1. Create your branch from `perf/session-reads-finish`, then `git merge origin/wip/session-reads-api`. Resolve conflicts in favour of `main`'s #571 code (`sessionById`, `treesOf`, `agent-session.tree-repository.ts`, `delivery.fleet-repository.ts`, `delivery.usage-history.ts`), then re-apply the seed's intent on top.
2. Delete `apps/api/.before/` if present. Keep `apps/api/src/__measure__/` only if it runs and is useful; otherwise delete it.
3. Read every seed change and list in your report what you kept, changed and dropped.

## Current code

- `retrieve()` in `agent-session.service.ts` still calls `mapped()`, which loads the whole Run (`repository.listRun`, `treeWithReports`). `sessionById()` (added by #571, used by start) reads only lineage and children with three statements.
- Seed: `view=status` on `GET /delivery/agent-sessions/:id` (`agent-session.schemas.ts`, `agent-session.controller.ts`, `service.status()`), ETag from a revision, SDK `retrieveStatus` and `AgentSessionStatus` (`sdk/src/resources/agent-sessions.ts`, `sdk/src/types/agent-sessions.ts`); `agent-session.runtime.repository.ts`; write changes in `runtime.ingest.service.ts`, `runtime.projection.service.ts`, `delivery.machine-repository.ts`, `delivery.commands-service.ts`.
- Authorization for the route: `apps/api/src/modules/delivery/delivery.worker-authorization.ts` (around line 332) may read the session again; remove that second read if it does.
- Helpers: `apps/api/src/db/query-count.ts`, `apps/api/src/platform/request-memo.ts`, `apps/api/src/db/json-sections.ts`.

## Requirements

1. **Measure first** with query-count tests and timings on local PostgreSQL for each route above, before and after. Say where the time goes: queries, Zod validation of the answer, serialization, authorization.
2. **Full read:** `retrieve()` uses `sessionById()` instead of `mapped()`. The answer is identical: add an equality test against `mapped()` on a Run of 300 executions before deleting `mapped()` if nothing else uses it.
3. **Status view:** `view=status` returns identity, parent, state, process status, end reason, stage, current task, last activity, the quota wait and a revision, from at most 2 statements, with no Run tree.
4. **Conditional read:** an `ETag` from the revision on both views; `If-None-Match` with the current revision answers `304` after the cheapest check that proves it, without loading the rest.
5. **Writes only on change:** session updates, heartbeats, runtime updates and runtime events skip the write when stored values already match, except the timestamps stale and lost detection read. Combine several events of one request into one write. A machine or session reads as lost at the same moment as today.
6. **Authorization** is unchanged for every caller: a worker reads only what it may read today. Test another organization's session, a worker that may not read it, and a reader that may.
7. No version field, alias or compatibility path.

## Behaviour table

| Situation | Before | After |
| --- | --- | --- |
| Full read of a session in a Run of 300 | loads all 300 | loads lineage and children only; same answer |
| `view=status` | n/a | state fields and revision, at most 2 statements |
| Same revision with `If-None-Match` | full answer | `304`, no body |
| Unchanged heartbeat | writes the row | writes only the liveness timestamp |
| Session silent past the lost threshold | marked lost | marked lost at the same moment |

## Tests

Equality with `mapped()`; status view fields; `304` and changed-revision `200`; another organization; a worker without access; unchanged heartbeat still counts as alive; two concurrent updates; query counts constant in Run size.

## Constraints

- Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.
- Scope: `apps/api/**` and `sdk/src/**`. Do not change `cli/` or `mcp/` (Phase 2).
- No migrations unless an index is needed; if so, create it without locking a table in use and say why.

## Verification

In `apps/api`: `npx vitest run src/modules/agent-sessions src/modules/delivery src/modules/runtime src/db`, the database tests you add on local PostgreSQL, and `NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit`. In `sdk`: touched tests, `pnpm build`, `npx tsc --noEmit`. Report each command with its result, and the before/after table per route.

## Deliverables

Conventional commits, a pull request into `perf/session-reads-finish`, and the report: Summary, Changes, Changed files, Verification table, Deviations, Known limitations, Follow-up actions.
