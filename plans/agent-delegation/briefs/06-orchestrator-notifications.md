# Phase 06 — Orchestrator notifications

Report: `plans/agent-delegation/reports/06-orchestrator-notifications-report.md`
Decisions: D05, D07, D13. Depends on Phase 05. Size: M.

## Objective

An orchestrator learns about every important child or route transition at its next action without remembering to check: a worker that ended 35 minutes ago or a quota that ran out 82 minutes ago can no longer go unnoticed.

## Current state (read these)

- MCP already appends one compact notice per guidance change to the next tool result: `mcp/src/live-guidance.ts` (+ tests). Reuse its mechanism (wrapper around tool results) instead of inventing another.
- MCP tool wrapper/error boundary: `withToolErrorBoundary` (find with grep) and tool registration in `mcp/src/server.ts`.
- Hooks: `cli/src/integration/hook-run.ts` (`contextOutput(harness, eventKind, text)` produces `additionalContext` for SessionStart/PreCompact today; reuse it), `hook-config.ts` (`MATCHERS`; Claude Code `PostToolUse` has a sync TODO matcher and an `async: true` activity matcher — async hooks cannot inject context), local state `children` map in `sdk/src/agent-session-state.ts`.
- Claude Code hook output (verified in docs 2026-11-08): `additionalContext` is accepted for SessionStart, UserPromptSubmit, PreToolUse, PostToolUse, PostToolUseFailure, PostToolBatch, Stop, SubagentStop; for Stop it "continues the conversation so Claude can act on the feedback". Format: `{ "hookSpecificOutput": { "hookEventName": "<Event>", "additionalContext": "<text>" } }`.
- Lifecycle transitions and reports: Phase 02 (runtime-update service, report submit, reconcile), route health: Phase 05, access requests: `delegation-access-tools.ts` / API `access-requests`.
- Daemon `events.next` and `startup.unconfirmed` journal event: Phase 04.

## Required changes

### A. API: `ExecutionNotice`

- Model (additive migration): `id` (`exntc_` prefix per ids conventions), `tenantId`, `recipientExecutionId`, `subjectExecutionId?`, `kind`, `summary` (≤ 300 chars), `payload Json`, `dedupeKey` (unique per tenant), `createdAt`, `seenAt?`; index `(tenantId, recipientExecutionId, seenAt)`.
- Kinds and producers (inside the same service calls that perform the transition; dedupe key in brackets):
  - `child.connected` — runtime-update to `connected` [`connected:<child>`]
  - `child.exited` — terminal runtime-update `exited|startup_failed|cancelled` [`terminal:<child>`]; summary e.g. "agy worker for Brief P2 exited: partial, quota (resets 22:35 UTC), recovery report filed"
  - `child.lost` — reconcile `lost` [`terminal:<child>`]
  - `child.report` — report submitted (final/partial/recovery) [`report:<reportId>`]
  - `child.question` — access request created or pending approval [`question:<requestId>`]
  - `child.unconfirmed` — daemon posts runtime-update metadata `{ startupUnconfirmed: true }` after the startup window [`unconfirmed:<child>`]
  - `scope.violation` — runtime-update with non-empty `scopeViolations` [`scope:<child>`]
  - `route.suspended` / `route.restored` — route health upsert changing status [`route:<scopeKey>:<status>:<resetAt>`]; recipients: every open execution that is the parent of a child created in the last 24 h (cap 50).
- Endpoints: `GET /delivery/executions/:id/notices?unseen=1&limit=20` (oldest first), `POST /delivery/executions/:id/notices/seen { ids }`. The execution itself (its credential) or the tenant user may read/mark. SDK methods.

### B. MCP

- After every tool call for a session with a current execution: if ≥ 15 s since the last check (or the tool was a `delegate*`/`orchestration_status`/`session_*` call), fetch unseen notices (1.5 s timeout, fail open), append a block and mark them seen:
  the block format and per-kind texts in `plans/agent-delegation/guidance/runtime-text.md` §5 (verbatim). At most 5 lines plus the count line. Never alter the tool's own result or error.
- `delegation_status` / `orchestration_status` text: list children with process status, work result, review status and a next-action hint (`review report`, `re-attempt`, `wait for reset`, `answer question`).

### C. Claude Code hooks

- Add a **sync** `PostToolUse` entry (no matcher = all tools) whose handler returns quickly unless the session has open children or a delegation in the last 24 h (local state flag `delegating: { until }`, set when the PreToolUse intent fires, when `delegate`'s MCP tool is used (PostToolUse sees `mcp__…__delegate`), or when a child attaches to this parent). When active: ask the daemon (socket method `notices.unseen` — add it in the daemon: proxies the API with a 10 s cache) else the API with a 1.5 s timeout; output the same block as `additionalContext`; mark seen.
- `UserPromptSubmit`: same block (so the user's next message comes with fresh state).
- `Stop`: if there are unseen **terminal** notices (`child.exited`, `child.lost`, `route.suspended`), return the Stop lead line from `guidance/runtime-text.md` §5 followed by the block as `additionalContext` so the turn continues once; mark them seen so the next Stop does not repeat (no loops).
- Keep total hook time within the existing 8 s ceiling; notice fetching gets ≤ 1.5 s.
- Other harnesses: Codex, Cursor, agy, Gemini — check their current hook output contracts in our adapters (`hook-config.ts`, `hook-normalize.ts`, and the harness docs linked in `docs/architecture/harness-capture-contracts.md`); add context injection only where the contract is documented; otherwise rely on the MCP path. Record a coverage table (harness × mechanism) in the report and in `docs/architecture/harness-capture-contracts.md`.

### D. Daemon

- Method `notices.unseen { executionId }` (API proxy with 10 s cache) and `notices.seen { executionId, ids }`.
- `events.next` also returns route events for waiters with `any: true`.
- Post `startupUnconfirmed` metadata after the startup window (Phase 04 journals it; now send it).

## Scope paths

`apps/api/prisma/schema/*.prisma` (+ migration), `apps/api/src/modules/delivery/**`, `apps/api/src/modules/agent-sessions/**` (notice producers), `apps/api/src/modules/runtime/runtime.binding.service.ts`, `apps/api/src/http/errors.ts`, `sdk/src/**` (notice contracts/resources), `mcp/src/**` (notice appender, status formatting), `cli/src/integration/hook-run.ts`, `hook-config.ts`, `hook-normalize.ts`, `sdk/src/agent-session-state.ts` (flag), `cli/src/daemon/**` (notices methods), `docs/architecture/harness-capture-contracts.md`, `docs/projects/mcp-agent-guide.md`.

## Tests

- API: each producer creates exactly one notice (dedupe); recipients for route notices; seen marking; auth (other executions cannot read).
- MCP: appender adds ≤ 5 lines + count, marks seen, respects the 15 s cache, fails open on API error, leaves errors untouched.
- CLI hooks: PostToolUse inactive session returns `''` without network; active session returns `additionalContext`; Stop continues once and not twice for the same notices; daemon-first, API-fallback.
- MCP typecheck; CLI typecheck (try once); delivery-db suite for notice persistence.

## Acceptance

- In a simulated run (mock API), a child exit produces a notice that appears in the orchestrator's next MCP tool result and in its next Claude Code PostToolUse/Stop context, exactly once.
- A route suspension reaches every orchestrator that delegated in the last 24 h at its next action.
