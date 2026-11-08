# Phase 02 — Ledger: lineage, attempts, process lifecycle, planning without gates

Report: `plans/agent-delegation/reports/02-ledger-lifecycle-and-lineage-report.md`
Decisions: D03, D05, D06, D08, D09, D10, D17. Size: L. May run in parallel with Phase 01.

## Objective

The API (and SDK contracts) support everything later phases need to record agents launched by any means:
lineage across Runs, native-ref parents, Brief attempts with a join endpoint, process lifecycle on runtime bindings with heartbeats and reconciliation, session state that trusts process facts, recovery reports, and planning records without an "implement" grant.

## Current state (read these)

- Schema: `apps/api/prisma/schema/delivery.prisma` — `model Execution` (~line 398: `runId` required, `briefId`, `parentExecutionId`, `delegationDepth`, `sourceRef` unique per tenant, `status`, `sessionOutcome`, `terminationReason`, `reportResult`, `accepted*`, `harnessSessionId`, `lastServerActivityAt`), `model Brief` (~304: `runId` required, `status` default `draft`, `scopePaths`, `forbiddenPaths`, `authorExecutionId`, `predecessorBriefId`, `lineageKind`, `continuationReason`, `issuedAt`), `model ExecutionRuntimeBinding` (~520: `provider`, `authority`, `taskRef/threadRef/runRef/nodeRef`, `runtimeStatus` default `pending`, `runtimeUpdatedAt`, `exitCode`, `terminationReason`, `metadata`), `model ExecutionReport` (~689: `kind`, `status` default `partial`, unique `(executionId, sourceRef)`), `model HarnessSession` (~867).
- Lineage: `apps/api/src/modules/delivery/delivery.execution-service.ts:168-192` `resolveDelegationDepth()` rejects ancestors from another Run (`projects/execution-parent-run-mismatch`, `apps/api/src/http/errors.ts:453`).
- Sessions: `apps/api/src/modules/agent-sessions/` (`agent-session.service.ts`, `.repository.ts` with `reconcile()` at ~155 auto-ending after 1 h without server activity, `.mapper.ts` computing state via `agentSessionState`, `.schemas.ts`, `.routes.ts`: `POST /delivery/agent-sessions`, `GET …`, `POST …/:sessionId/end`). SDK types: `sdk/src/types/agent-sessions.ts` (`AGENT_SESSION_ACTIVE_MS = 2 min`, `AGENT_SESSION_IDLE_MS = 15 min`, `agentSessionState()`, `StartAgentSessionInput` with `parentSessionId`).
- Runtime binding endpoints: `apps/api/src/modules/delivery/delivery.routes.ts:401-410` (`POST /delivery/executions/:executionId/runtime-binding` → `controller.bindDelegationRuntime`, `POST …/runtime-update` → `controller.updateDelegationRuntime`); service `apps/api/src/modules/runtime/runtime.binding.service.ts`. MCP `delegation_bind` shows the current input (`authority: 'projects'|'external'`).
- End reasons: `@876/projects/agent-end-reason` (`formatEndReason`, `AgentEndReason`).
- Planning gates: `mcp/src/work-authorization.ts:12-21` (`IMPLEMENT` for `runs_create/update`, `run_tasks_create/update`, `run_steps_create/update`, `execution_create`), plus role overrides at ~50-60. API-side harness authorization: `apps/api/src/modules/runtime/runtime.work-authorization.service.ts`, `sdk/src/work-structure.ts:230-250` (`checkWorkAuthorizationEligibility`).
- Brief context: MCP tool `brief_context` (`mcp/src/tool-definitions.ts:~1404`) and its API endpoint (find with `grep -rn "briefContext\|brief-context" apps/api/src sdk/src`).

## Required changes

### A. Schema (one additive migration, e.g. `<ts>_agent_delegation_lifecycle`)

- `Execution`: `nativeRef String? @map("native_ref")`, `continuationOfExecutionId String? @map("continuation_of_execution_id")` (self-relation `ExecutionContinuation`, `onDelete: SetNull`), `continuationNote String? @map("continuation_note")`, `@@index([tenantId, nativeRef])`.
- `ExecutionRuntimeBinding`: `pid Int?`, `hostId String? @map("host_id")`, `heartbeatAt BigInt? @map("heartbeat_at")`, `@@index([runtimeStatus, heartbeatAt])`.
- No enum migrations: `authority` gains value `observed`; `runtimeStatus` values are exactly `pending | starting | connected | running | exited | lost | startup_failed | cancelled` (validate in Zod/SDK contract, export the list from the SDK).
- `ExecutionReport.kind` accepts `recovery` (find the kinds list in the SDK contracts and add it; add its report contract text: "Synthetic report written by the daemon, a hook or the server when the worker filed none").
- Run `pnpm --filter @876/projects-api generate`.

### B. Lineage is not Run membership (D09)

- `resolveDelegationDepth`: drop the same-Run check; keep cycle detection and depth. Remove `projects/execution-parent-run-mismatch` from `errors.ts` and every reference/test.
- Execution creation paths: when `briefId` is given and `runId` is omitted, use the Brief's Run; when both are given and differ, error `projects/execution-brief-run-mismatch` (add it if it does not exist).

### C. Session start with native refs and parent context (D03)

`POST /delivery/agent-sessions` (+ SDK `StartAgentSessionInput`, schemas, controller, service) accepts:

- `nativeRef?: string` — the session's own native ref (`<harness>:<nativeSessionId>[#<agentId>]`, max 300 chars, validated format). If an **open** execution with the same `nativeRef` exists in the tenant, return it (idempotent attach; hooks and MCP may race).
- `parent?: { sessionId: string } | { nativeRef: string }` in addition to the existing `parentSessionId` (keep one input shape: replace `parentSessionId` with `parent` everywhere — no dual field; update the CLI hook client call site `cli/src/integration/hook-client.ts` and MCP `session_start` accordingly).
  - `nativeRef` parent: resolve to the newest open execution with that `nativeRef`; if none, create the parent's root session first (same path as a root start, title "Agent session", identity harness = the ref's harness, project from the request's `projectId|projectKey`, which is then required) and attach the child to it.
- `briefId?: string` — start the child as an attempt on that Brief (same rules as E below).
- Store `nativeRef` on the created execution.

### D. Process lifecycle on runtime bindings (D05)

- `runtime-binding` endpoint accepts `authority: 'projects' | 'external' | 'observed'`, `provider` (free string; daemon uses `876-daemon`), `pid?`, `hostId?`, `metadata?`.
- `runtime-update` endpoint accepts `{ runtimeStatus?, exitCode?, signal?, endReason?, endDetail?, pid?, hostId?, heartbeat?: true, metadata?: object (shallow-merged), scopeViolations?: string[] }`.
  - Valid transitions: `pending → starting → connected → running → {exited, lost, startup_failed, cancelled}`; `starting → running` allowed (not every harness connects); `starting → startup_failed`; terminal states are final (same terminal update is idempotent and returns 200; a different later update returns `projects/runtime-status-terminal`).
  - `heartbeat: true` sets `heartbeatAt = now`; `exitCode/endReason/endDetail` set `exitCode` and `terminationReason = formatEndReason(endReason, endDetail)`.
  - Callers: the user/daemon credential may update any execution in the tenant; an execution's own delegated credential may only set `connected`/`running` and heartbeat on itself. Check and adapt the existing auth on these routes (`requireInternalKey` + caller resolution) — document what you found.
- Add `lost` to `AgentEndReason` if missing (and `max-runtime` for the daemon's runtime cap).

### E. Brief attempts and the join endpoint (D08)

- `POST /delivery/briefs/:briefId/attempts` body `{ sessionId?, nativeRef?, parent?: {sessionId}|{nativeRef}, continuationOfExecutionId?, continuationNote?, identity? }` → `{ execution, brief, attempt: number, created: boolean }`. Rules (from D08):
  1. no `sessionId` and no open execution for `nativeRef` → create the attempt execution (parent = resolved `parent` else `brief.authorExecutionId`; run = brief's Run; role from `brief.kind` mapping: implementation→implementer, research→researcher, review→reviewer, verification→verifier, else implementer);
  2. caller execution is a child without a Brief → set its `briefId` and `runId` to the Brief's;
  3. caller already on this Brief → return it, `created: false`;
  4. caller is a root with its own Issue/Run → create a new attempt for the same harness session/`nativeRef` (move `nativeRef` to the new execution) and end the root with outcome `superseded`-equivalent (use the closest existing outcome and set `reportSummary` "Continued as attempt <id> on Brief <key>");
  5. caller on a different Brief → `projects/brief-attempt-conflict` (message names both Briefs).
  - First attempt on a `draft`/`ready` Brief marks it issued (`issuedAt`), following existing status rules; a closed Brief rejects attempts (`projects/brief-closed` or the existing equivalent).
  - `attempt` = 1-based position of the execution among executions with this `briefId` ordered by `createdAt, id`.
  - When `continuationOfExecutionId` is omitted on a re-attempt, set it to the previous attempt's id automatically.
- Brief context read (existing endpoint) includes `attempts: [{ executionId, attempt, status, processStatus, reportStatus, continuationNote }]` (most recent 10).
- SDK: `client.delivery.briefs.attempt(organizationId, briefId, input)` (name per existing resource conventions).

### F. Derived session state and API shape

- `agentSessionState(input, now)` gains `process?: { status: RuntimeStatus; heartbeatAt: string | null } | null`: terminal status → `ended`; non-terminal with `heartbeatAt` older than 180 s → `stalled`; otherwise existing activity rules. Export `AGENT_PROCESS_STALE_MS = 180_000` and `AGENT_PROCESS_LOST_MS = 600_000`.
- Agent session API objects (list/retrieve/orchestration status) include `processStatus`, `processHeartbeatAt`, `processAuthority`, `briefId`, `attempt` (when on a Brief), `nativeRef`.

### G. Reconciliation (D05, D06)

Extend `reconcile()` in `agent-session.repository.ts` (same predicate/idempotency style):

- open execution, binding non-terminal, `heartbeatAt` (or binding `runtimeUpdatedAt` when null) ≤ now − 600 s → binding `lost`, execution finished `failed`, `terminationReason = formatEndReason('lost', 'No process heartbeat for 10 minutes.')`.
- open execution, binding terminal (`exited|startup_failed|cancelled|lost`) for ≥ 120 s → finalize execution: `completed` if it has a `final` report, `cancelled` for `cancelled`, else `failed`.
- After commit, for each finalized execution without any report, write a server recovery report (`kind: recovery`, `status: partial` or `failed`, `sourceRef: server:recovery:<executionId>`, body sections per plan §12 with "No diff available (process lost)").
- Keep the existing one-hour activity rule only for executions **without** a runtime binding.

### H. Planning without implement grants (D10)

- `mcp/src/work-authorization.ts`: remove requirements for `runs_create`, `runs_update`, `run_tasks_create`, `run_tasks_update`, `run_steps_create`, `run_steps_update` (non-`verify` kinds), `execution_create` (all roles). Keep `verification_*` and `github_merge`.
- Search the API for equivalent server-side enforcement on those writes (`grep -rn "authorizedActions\|isActionAuthorized\|checkWorkAuthorizationEligibility" apps/api/src`) and remove it for those writes only; keep harness-session authorization recording intact. Document every gate you removed or kept.

### I. Reports from non-worker principals

The report submit endpoint must accept a `recovery` report for an execution from the tenant user/daemon credential (not only from the execution's own credential), idempotent by `sourceRef`. Verify current behaviour and adapt.

### J. Docs

`docs/projects/domain-model.md` (lineage vs Run, attempts, process status), `docs/architecture/projects-delivery-lifecycle.md` (lifecycle states and who writes them). Keep it factual; Phase 07 polishes.

## Agent-facing text (install verbatim)

Error messages for the Phase 02 codes in `plans/agent-delegation/guidance/errors.md`; the server recovery report (title, summary, body) in `guidance/runtime-text.md` §6 "Server"; the `recovery` report-kind contract text: "Written by 876 when a worker ends without a report. It records what 876 observed (exit cause, changed paths, scope) and never proves that a check passed."

## Scope paths

`apps/api/prisma/schema/delivery.prisma`, new migration folder, `apps/api/src/modules/delivery/**`, `apps/api/src/modules/agent-sessions/**`, `apps/api/src/modules/runtime/runtime.binding.service.ts` (+ controller/schemas it uses), `apps/api/src/http/errors.ts`, `sdk/src/types/agent-sessions.ts`, `sdk/src/**` contracts/resources for sessions, briefs, executions, reports, end reasons, `mcp/src/work-authorization.ts` (+ test), `cli/src/integration/hook-client.ts` (parent field rename only), MCP `session_start` call site (parent field rename only), the two docs above.

Forbidden: hooks behaviour beyond the field rename, daemon code, guidance text.

## Tests

- API unit: `resolveDelegationDepth` across Runs (allowed), cycles (rejected), depth; runtime-update transition table (every allowed and rejected transition; idempotent terminal); `agentSessionState` with process input; work-authorization gates removed/kept.
- DB integration (delivery-db suite; add your test file to `apps/api/vitest.delivery-db.config.ts` include list): session start with `nativeRef` idempotency and native-ref parent auto-creation; brief attempts rules 1–5; reconcile lost/terminal finalization and server recovery report; report submit of `recovery` by user credential.
- Run the touched API unit tests and `pnpm test:api:delivery-db` (if the container is up). SDK tests for changed types. MCP tests for `work-authorization`.

## Acceptance

- A child in Run B can have a parent in Run A.
- `POST /delivery/agent-sessions` twice with the same `nativeRef` returns one execution.
- A Brief can have three attempts with `continuationOfExecutionId` chaining and attempt numbers 1–3; no successor Brief needed.
- A binding with a 10-minute-old heartbeat is reconciled to `lost` with a recovery report; a terminal binding finalizes its execution within the next reconcile after 120 s.
- `runs_create` no longer needs an implement grant.
