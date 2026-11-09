# Phase 06b report — MCP notice appender, status text, daemon notice methods

Status: complete
Worker: Antigravity / Gemini 3.8 Flash / high
Started: 2026-11-09 01:27 UTC Ended: 2026-11-09 01:52 UTC

## Summary

Implemented Phase 06 §B and §D covering MCP notice decoration, delegation status text formatting, daemon notification methods, route events, and unconfirmed startup reporting. MCP tool executions now decorate results with a compact notice block from `guidance/runtime-text.md` §5 (up to 5 lines plus count) for sessions with an active execution, checked at most every 15 seconds or immediately upon `delegate*`, `orchestration_status`, or `session_*` calls. Notice delivery fails open and marks retrieved notices as seen without mutating underlying tool outputs or errors. Child delegation status lines now include all next-step hints per runtime-text §4, including quota reset times and recovery reviews. On the daemon side, socket methods `notices.unseen` and `notices.seen` were implemented with a 10-second TTL cache, `events.next` returns route events for waiters with `any: true`, and `startupUnconfirmed` metadata is enqueued in the outbox after the startup window expires.

## Changes

| Path | Change |
| ---- | ------ |
| `sdk/src/agent-daemon/protocol.ts` | Added `any?: boolean` to `EventsNextParams`, `route` field to `DaemonEvent`, and `'notices.unseen'` / `'notices.seen'` methods to `DaemonMethods`. |
| `mcp/src/notice-appender.ts` | Created MCP notice appender proxy, time/block formatters adhering to §5 guidance, 15 s throttle with immediate bypass for delegation and session tools, and fail-open seen marking. |
| `mcp/src/notice-appender.test.ts` | Unit tests for notice formatting, count threshold, 15 s debounce, bypass tools, fail-open behavior, and error immutability. |
| `mcp/src/server.ts` | Wrapped MCP server tool registration with `withNoticeAppender` outside `withLiveGuidance`. |
| `mcp/src/delegate-tools.ts` | Added `re-delegate after {resetTime}` next-step hint to `formatDelegationStatusLines` when quota/route suspension is recorded. |
| `mcp/src/delegate-tools.test.ts` | Added test cases verifying all §4 status line variants including synthetic reports, access requests, accepted states, and route quota resets. |
| `cli/src/daemon/notices.ts` | Created `createDaemonNoticesCache` implementing 10-second cache, fail-open proxying to Projects SDK notices API, and cache pruning upon seen marking. |
| `cli/src/daemon/notices.test.ts` | Unit tests for 10-second cache TTL, unseen queries, seen cache eviction, and fail-open resilience. |
| `cli/src/daemon/index.ts` | Registered `'notices.unseen'` and `'notices.seen'` socket RPC handlers wired to daemon notices cache. |
| `cli/src/daemon/engine.ts` | Enqueued `startupUnconfirmed` metadata in outbox on startup window expiration; added `recordRouteEvent` and route event routing to `events.next` waiters with `any: true`. |
| `cli/src/daemon/delegations.ts` | Emitted route event via `options.engine.recordRouteEvent` when route health is upserted as suspended upon exit classification. |
| `cli/src/daemon/events-route.test.ts` | Unit tests verifying `events.next` delivery of route events to `any: true` waiters and outbox enqueueing of `startupUnconfirmed`. |

## Contracts added or changed

- **Daemon Socket Methods (`@876/projects/agent-daemon`):**
  - `notices.unseen`: `{ executionId: string }` -> `{ notices: ExecutionNotice[] }` (proxies API with 10 s cache).
  - `notices.seen`: `{ executionId: string, ids: string[] }` -> `{ seen: string[], count: number }` (marks seen on API and prunes daemon cache).
- **Daemon Events:**
  - `EventsNextParams`: added `any?: boolean`.
  - `DaemonEvent`: added optional `route?: { scopeKey: string; status: 'suspended' | 'restored' | 'healthy'; reason?: string | null; resetAt?: number | null } | null`.
- **MCP Notice Appender:**
  - `withNoticeAppender`: wraps McpServer tool handlers, checking `client.delivery.executions.notices.list` with 1500 ms timeout and appending notice block formatted according to `guidance/runtime-text.md` §5.
  - `shouldForceNoticeCheck`: forces immediate check on `delegate*`, `delegation*`, `orchestration_status`, and `session*` tools.
- **MCP Status Formatting:**
  - `formatDelegationStatusLines`: added `re-delegate after {resetTime}` to `next:` hints when quota or reset time is present in terminal reason.

## Decisions taken during implementation

- **Notice caching and cache eviction:** When `notices.seen` is invoked on the daemon, in addition to calling the API endpoint, seen IDs are immediately pruned from the in-memory cache so subsequent calls within the 10 s window do not repeat acknowledged notices.
- **Fail-open notice appender:** Both notice retrieval and notice seen acknowledgement in MCP are protected by timeouts (1.5 s) and catch-all blocks so network errors or API latency cannot disrupt or fail tool results.
- **Route event delivery in `events.next`:** In `Engine`, route events increment sequence numbers and are stored in `routeEvents`. Waiters specifying `any: true` receive either terminal process events or route events in monotonic sequence order, whereas specific-execution or parent-execution waiters without `any: true` only observe terminal process events.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm --filter @876/projects-mcp exec vitest run src/notice-appender.test.ts` | 13 passed | Observed |
| `pnpm --filter @876/projects-mcp exec vitest run src/delegate-tools.test.ts` | 13 passed | Observed |
| `pnpm --filter @876/projects-mcp exec vitest run src/server.test.ts` | 9 passed | Observed |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/notices.test.ts` | 4 passed | Observed |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/events-route.test.ts` | 3 passed | Observed |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/delegations.test.ts` | 6 passed | Observed |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/daemon.integration.test.ts` | 12 passed | Observed |
| `cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit` | Exit code 0 | Observed |
| `cd /root/projects/876-projects/cli && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit` | Exit code 0 | Observed |
| `pnpm exec prettier --write sdk/src/agent-daemon/protocol.ts cli/src/daemon/delegations.ts cli/src/daemon/engine.ts cli/src/daemon/index.ts cli/src/daemon/notices.ts cli/src/daemon/notices.test.ts cli/src/daemon/events-route.test.ts mcp/src/delegate-tools.ts mcp/src/delegate-tools.test.ts mcp/src/notice-appender.ts mcp/src/notice-appender.test.ts mcp/src/server.ts` | Clean / formatted | Observed |
| `pnpm exec eslint sdk/src/agent-daemon/protocol.ts cli/src/daemon/delegations.ts cli/src/daemon/engine.ts cli/src/daemon/index.ts cli/src/daemon/notices.ts cli/src/daemon/notices.test.ts cli/src/daemon/events-route.test.ts mcp/src/delegate-tools.ts mcp/src/delegate-tools.test.ts mcp/src/notice-appender.ts mcp/src/notice-appender.test.ts mcp/src/server.ts` | Clean (0 errors, 0 warnings) | Observed |

## Out-of-scope edits

none

## Not done / remaining work

- Phase 06 §C (Claude Code hooks and adapter context injection): reserved for Chunk 06c.

## Notes for later phases

- Chunk 06c can query the daemon socket method `notices.unseen` with `{ executionId }` to obtain cached notices for hook context injection (`PostToolUse`, `UserPromptSubmit`, `Stop`), and acknowledge them via `notices.seen`.
- Route events in `events.next` return with `runtimeStatus: 'suspended'` and a populated `route` field containing `scopeKey`, `status`, `reason`, and `resetAt`.

## Orchestrator review

Verdict: **accepted with fixes** (2026-11-09).
Fixes: the appender resolved the caller from alias env vars (`PROJECTS_CALLER_EXECUTION_ID`, `PROJECTS_EXECUTION_ID`); it now reuses `resolveCallerExecutionId` from `delegate-tools.ts`. It marked all fetched notices (up to 20) seen while showing 5, so the overflow was lost; only the shown notices are marked seen now.
Checks (observed): MCP `notice-appender`, `delegate-tools`, `server` tests 35/35; MCP `tsc --noEmit` exit 0.
