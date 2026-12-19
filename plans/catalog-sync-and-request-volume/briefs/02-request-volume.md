# Projects API request volume

Issue: PROJ-987. Report: `plans/catalog-sync-and-request-volume/reports/02-request-volume.md`. Starts after Phase 1.

## Evidence (876-projects-api, one hour on 2026-12-19, Workers observability)

| Route | Calls/h | CPU ms |
| --- | --- | --- |
| GET /v1/organizations/:org/delivery/agent-sessions/:id | 90 | 10,422 |
| POST …/agent-sessions/:id/update | 49 | 7,781 |
| POST …/delivery/machines/:m/execution-requests/claim | 43 | 5,867 |
| POST …/guidance/resolve | 8 | 5,812 (≈730 ms each) |
| POST …/runtime/events | 68 | 5,210 |
| POST …/delivery/ai-catalog/resolve | 83 | 5,155 |
| POST …/executions/:id/runtime-update | 18 | 2,726 |
| POST …/delegation-tokens/verify | 28 | 2,212 |

Also: the web UI fetches `GET …/delivery/ai-catalog/models/:model/prices` once per model (dozens at once on one page load). Each request also costs Core lookups (CORE-120 handles the Core side in the 876 repo).

Callers: `cli/src/daemon/*` (HEARTBEAT_MS 60 s, poll-backoff 5–60 s, commands API_POLL_MS 5 s), `mcp/src/agent-session-tools.ts` (MCP_ACTIVITY_INTERVAL_MS 15 s), CLI hooks that resolve the AI catalog and fetch the agent session on every hook event.

## Target

At least a 60% cut in projects-api requests and CPU at the same fleet activity, with no loss of live presence correctness (stale detection windows must still hold; adjust server thresholds together with client intervals).

## Do

1. **Hooks and MCP:** stop fetching the agent session and resolving the AI catalog on every hook event. Cache the resolve result locally (on disk, keyed by harness+model, TTL 24 h) and the session state for the life of the process; send updates only when something changed (stage, task list, model), coalescing within a window (≥30 s) except for start/end.
2. **Daemon polling:** replace fixed 5 s polls (`commands.ts`) with the existing backoff, and claim polling with backoff that resets on activity. Keep one heartbeat per machine per 60 s; do not send per-session heartbeats when a machine heartbeat covers them. If server stale thresholds depend on the old intervals, update them consistently (search for the threshold constants).
3. **Runtime events:** batch `runtime/events` and `runtime-update` client side (flush every ≤30 s or on end) if the endpoint accepts arrays; if not, add array support server side.
4. **Prices N+1:** add one batched endpoint (or include prices in the models list response) and make the web UI use it; delete the per-model call path from the UI.
5. **guidance/resolve at ~730 ms CPU:** profile and fix the cause (caching compiled guidance per org/revision is acceptable).
6. Report a table of request counts per minute for one idle agent and one active agent, before and after, measured by counting calls in tests or a local run against a fake server.

## Scope

`cli/src/**`, `mcp/src/**`, `sdk/src/**`, `apps/api/src/**` (endpoints above), `apps/web/**` only for the prices change.

## Verify

Tests for each behaviour change (coalescing, cache hit, backoff, batch flush on end, batched prices). Package tests and `tsc --noEmit` for every touched package. Do not deploy.

## Rules

Read `AGENTS.md`. Do not commit, push, deploy, run migrations or write to any database. No compatibility shims: replace old call paths. No run logs or scratch files.
