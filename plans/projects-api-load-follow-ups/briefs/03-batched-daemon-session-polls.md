# Batched daemon session polls

Issue: PROJ-1208. Branch: `perf/projects-api-load-follow-ups-03-daemon-polls` from `perf/projects-api-load-follow-ups`, **after PROJ-1206 is merged into `main`** (merge `origin/main` into the integration branch first). Report: `plans/projects-api-load-follow-ups/reports/03-batched-daemon-session-polls.md`. Read `plan.md` and D02 first.

## Objective

The daemon reads all the sessions it watches with one request per tick instead of one request per session every 15 s.

## First: what PROJ-1206 already did

Read `plans/projects-api-compute/reports/01-session-reads-report.md` and `02-fewer-tool-calls-report.md` and the merged diffs in `cli/src/daemon/` and `apps/api/src/modules/agent-sessions/`. If the daemon already polls through one batched status request at 30 s or slower, write the report saying so, with file and line, and stop.

## Current code (before PROJ-1206)

- `cli/src/daemon/engine.ts`: timing defaults `startupPollMs: 30_000`, `sessionPollMs: 15_000` (about line 188). `watchStartup` (about line 3679) and `watchWorkerSession` (about line 3739) call `this.options.api()?.session(entry.executionId)` per entry from the tick loop (about line 3604). They read `processStatus`, `endedAt`, `state`, `endReason.detail` (`serverCancellationReason`, about line 205), `isRemoteSessionTerminal` (about line 346), `lastActivityAt`, `runtimeSummary.lastActivityAt`, `runtimeSummary.waiting`, `activity.at`.
- `cli/src/daemon/api.ts`: `session()` and `sessionLookup()` (about line 633).

## Requirements

1. **Server:** if PROJ-1206's status view reads one session per request, add `POST /v1/organizations/:org/delivery/agent-sessions/status` with `{ ids }` (1 to 50 unique ids), returning the same status fields per readable id from one query. Register it before `/:sessionId`. Ids the caller cannot read under the single read's rules are omitted. Add `agentSessions.status(org, ids)` to the SDK.
2. **Daemon:** `sessionPollMs: 30_000`. Each tick, collect the due entries from `watchStartup` and `watchWorkerSession`, skip entries with local harness activity in the last 30 s, read them in one call (chunks of 50), then run the existing per-entry logic on each result. A failed batch changes no entry and retries next tick. Remove the per-entry reads you replace.

## Behaviour table

| Situation | Before | After |
| --- | --- | --- |
| 10 watched sessions, idle | 40 reads a minute | at most 2 requests a minute |
| Server cancels a session | seen within 15 s or via the command channel | within 30 s or via the command channel |
| Quota waiting | seen within 15 s | within 30 s |
| Session ended on server | remembered as an ended dependency | same |
| Batch request fails | n/a | no change; retried next tick |

## Tests

API: validation (0, 51 and duplicate ids), another tenant's id omitted, a worker token limited as the single read limits it, field equality with the single read, at most 3 queries for 50 ids. CLI: one request per tick for N entries, skip on fresh activity, cancel, terminal and quota handling through the batch, a failed batch.

## Scope

`apps/api/src/modules/agent-sessions/**`, `sdk/src/**`, `cli/src/daemon/**`.

## Constraints

- Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.
- No compatibility path; no migrations.
- Do not change hooks, MCP or the web.

## Verification

`npx vitest run` on the touched test files in `apps/api`, `sdk` and `cli`; `pnpm build` in `sdk`; `npx tsc --noEmit` in all three. Report each command with its result, and a before/after table of requests per minute for one daemon watching 10 sessions, counted in tests.

## Deliverables

Conventional commits, a pull request into `perf/projects-api-load-follow-ups`, and the report: Summary, Changes, Changed files, Verification table, Deviations, Known limitations, Follow-up actions.
