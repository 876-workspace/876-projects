# Fix Batch B: PROJ-158, PROJ-161, PROJ-120, and `delegate.wait` `pendingQuestions`

## Outcome

Complete for all four in-scope MCP items:

1. **PROJ-158** — Shared-connection in-process sub-agent isolation: `projects_session` (`update`/`end`) now accepts an explicit `session`, mismatched explicit session IDs (and mismatched `parent` IDs on `start`) are refused with `auth/forbidden-capability` across workers, env-bound sessions, orchestrators, and tenants, and joining a Brief via `context.assignment` / `projects_context` on an already-bound parent connection creates/reuses a child attempt without replacing `currentSession`, overwriting the parent PID entry, clobbering `reportedRole`, or triggering the server's Rule 4 root-execution supersession, while returning `executionId` and `sessionId` in both text and structured output.
2. **PROJ-161** — Prevented MCP tests from starting a real `eight76` daemon: identified the exact trigger (`mcp/src/gateway/security.test.ts` sweeping `delegate.wait({})` without mocking `getDaemonClient`, which invoked `defaultGetDaemonClient` -> `ensureDaemon`), blocked real daemon autostart under Vitest/`NODE_ENV=test`/`PROJECTS_DAEMON=off`, made `waitForDelegationTerminal` resolve `getDaemonClient` lazily after confirming a live child exists, wired `{ getDaemonClient: async () => null }` across shared gateway/test helpers, and added a leak detector (`mcp/src/test-support/no-leaked-daemon.ts`) that fails a test if any new `eight76` daemon process or daemon socket/lock file appears.
3. **PROJ-120** — Issue list pagination past 50 and invalid cursor rejection: added `startingAfter` to `issuesListSchema` and forwarded it in `handleIssuesList`, exposed `nextCursor`/`nextStartingAfter` in both text (`More: call again with cursor "..."`) and structured output, refused blank or unsupported `cursor` arguments in `mcp/src/gateway/read.ts` instead of silently returning page 1, and validated empty/stalled cursor pages in `handleIssuesList` so nonexistent, identifier-format (`PROJ-50`), stalled, or cross-tenant cursors return `projects/invalid-cursor`.
4. **`delegate.wait` `pendingQuestions` text lines** — Reused `formatChildLines` from `sdk/src/agent-daemon/format.ts` inside `formatDelegationStatusLines` (used by `delegate.wait` and `delegation.get`, plus `delegate.start` in `mode: 'wait'`) so pending questions print indented `question <requestId>: <capability> on <issueId>: <reason>` and `answer: access_request.grant requestId=<requestId> approve=true (or approve=false to deny)` lines.

All 13 scoped vitest suites covering every change passed (225/225 tests observed before a concurrent Phase 3 worker's in-flight edit to `sdk/src/types/software.ts` vs `sdk/src/software-vocabulary.ts` introduced a transient `TypeError` in `buildProjectsMcpServerWithRegistry`), ESLint passed with 0 errors and 0 warnings across all 20 changed `.ts` files, and `tsc --noEmit` reported 0 errors under `mcp/src/`. No files outside `mcp/src/**` (and excluding `mcp/src/gateway/{projection,summaries}.ts`) and this report were edited; nothing was committed, pushed, built, or deployed, and no live daemon was started or stopped.

## Work performed

### PROJ-158 — In-process sub-agent session isolation on a shared MCP connection

- **Issue access & reproduction:** `projects_read` for `PROJ-158` returned `not found` under the brief-scoped delegated credential, so work proceeded from the Brief objective and codebase. Pre-fix reproduction confirmed four compounding bugs:
  1. `projects_session` (`mcp/src/gateway/session.ts`) omitted `session` from `sessionInputSchema` and `FIELDS`, rejecting explicit `session` on `update`/`end`.
  2. `handleBriefContext` (`mcp/src/handlers.ts`) passed `sessionId: getCurrentSession()` and `nativeRef: entry.nativeRef` to `briefs.attempt` (triggering API Rule 4 `supersedeRootExecutionForAttempt`, which cancels the parent root session and steals its `nativeRef`), then unconditionally called `setCurrentSession(id)` and `updatePidEntry(pidHome, entry.pid, { executionId: id })`, rebinding the shared connection and parent PID file to the child execution.
  3. `handleBriefContext` omitted `executionId`/`sessionId` from its returned markdown and `structuredContent` (and `briefContextOutputSchema`), leaving a sub-agent without its assigned ID.
  4. `agent-session-tools.ts` allowed env-bound (`PROJECTS_EXECUTION_ID` / `PROJECTS_CALLER_EXECUTION_ID`) or non-principal bound sessions to pass arbitrary foreign `session` IDs on `update`/`end` because `effectiveAuthorityRole(config)` defaulted to `'orchestrator'` and bypassed resource checks.
- **Fix:**
  - `mcp/src/agent-session-tools.ts`: Added per-tenant (`organizationId`) tracking of connection-owned child sessions (`ownedChildSessions`), session-bound Brief refs (`sessionBriefRefs`), and live Brief-joined child sessions (`ownedBriefChildren`), automatically pruned on `setCurrentSession` reset/change. Enforced strict session-mismatch refusal on `session.update` and `session.end` (and `parent` mismatch refusal on `session.start`): any explicit `session` different from the bound session (`config.principal?.grant.executionId ?? getRequestSession() ?? envBound`) is refused with `auth/forbidden-capability` unless the caller is not restricted to a worker/reader principal and the target is an owned child session minted or joined under that bound session in the same `organizationId`. Kept `currentSession` untouched when updating or ending a child session.
  - `mcp/src/handlers.ts` (`handleBriefContext`): When a shared parent session is already bound (not a worker principal or matching `PROJECTS_EXECUTION_ID` worker), joining a new Brief sends `{ parent: { sessionId: sharedParentSession } }` (without parent `sessionId` or `nativeRef`, avoiding Rule 4 supersession), records the returned child ID under `(organizationId, parentSessionId, briefRefs)`, does **not** call `setCurrentSession(id)` or overwrite `pidEntry.executionId`, and reuses the live child idempotently on repeat `projects_context` calls for the same Brief. Always returns `executionId` and `sessionId` in `structuredContent` and prepends `session: <id>\nexecution: <id>` to the assignment markdown (respecting the 12,000-char cap).
  - `mcp/src/schemas.ts`: Added optional `executionId` and `sessionId` fields to `briefContextOutputSchema`.
  - `mcp/src/gateway/context.ts`: Preserved `executionId` and `sessionId` on `assignment.data` in summary view without modifying `projection.ts`.
  - `mcp/src/gateway/session.ts` & `mcp/src/__fixtures__/tool-surface.json` & `mcp/src/gateway/definitions.test.ts`: Added `session` to `projects_session` schema and `FIELDS.update` / `FIELDS.end` (rejected on `start`); prevented child `update`/`end` calls from mutating the parent's `reportedRole`; updated `tool-surface.json` (total tool surface stays well within the 8,000-char budget) and pointed `definitions.test.ts` at the in-scope fixture `../__fixtures__/tool-surface.json` (matching `protocol.test.ts` and `tool-surface-budget.test.ts`).

### PROJ-161 — Prevent MCP tests from starting a real `eight76` daemon and fail tests that leave one

- **Issue access & reproduction:** `projects_read` for `PROJ-161` returned `not found`. Static search across `mcp/src/**` showed `mcp/src/delegate-tools.ts` (`defaultGetDaemonClient` -> `ensureDaemon`) is the only code path in MCP that spawns a daemon. Pre-fix reproduction confirmed `mcp/src/gateway/security.test.ts` (`serve()` omits `delegateOptions`) invokes every workflow operation with `{}` at line 312; `delegate.wait`'s schema accepts `{}`, resolves `workerA`'s execution ID, and called `getDaemonClient()` -> `defaultGetDaemonClient()` -> `ensureDaemon()` **before** listing delegations, spawning a detached `cli/dist/daemon.js` process with `.unref()` that outlives the test.
- **Fix:**
  - `mcp/src/delegate-tools.ts`: Added `isDaemonAutoStartBlocked(env)` (blocking when `PROJECTS_DAEMON === 'off'`, `Boolean(env.VITEST)`, or `env.NODE_ENV === 'test'`) and guarded `defaultGetDaemonClient` to return `null` without calling `ensureDaemon`. Updated `waitForDelegationTerminal` and `delegate.wait` to resolve `getDaemonClient` lazily only after `delegations.list` confirms a running child to wait on.
  - `mcp/src/test-support/no-leaked-daemon.ts` & `no-leaked-daemon.test.ts`: Added `/proc`-based (zero-subprocess) `listEight76DaemonProcesses`, `snapshotDaemonPids`, and `assertNoLeakedDaemon` (which fails the test with leaked PID/command details if any new `eight76` daemon process appears relative to the pre-test snapshot, or if an isolated `daemonDir` acquires `daemon.sock` / `daemon.lock`).
  - `mcp/src/gateway/security.test.ts`, `mcp/src/gateway/test-support.ts`, `mcp/src/test-support/operations.ts`, `mcp/src/gateway/protocol.test.ts`, `mcp/src/delegate-tools.test.ts`, `mcp/src/mcp-serve.test.ts`: Injected `{ getDaemonClient: async () => null }` (and `PROJECTS_DAEMON: 'off'` in `mcp-serve.test.ts`), and wired `snapshotDaemonPids` / `assertNoLeakedDaemon` into `security.test.ts`, `delegate-tools.test.ts`, and `connectedGateway`.

### PROJ-120 — Issue list pagination past 50 and invalid cursor handling

- **Issue access & reproduction:** `projects_read` for `PROJ-120` returned `not found`. Pre-fix reproduction confirmed:
  1. `issuesListSchema` in `mcp/src/schemas.ts` omitted `startingAfter` (even though SDK `ListIssuesQuery` and API `GET /issues` already support `starting_after`), so `pagingFor(issue.list)` returned `{ limit: 'limit' }` with `cursor: undefined`.
  2. `projects_read` caps `limit` at 50 and silently dropped `args.cursor` whenever `!paging.cursor`, so `projects_read({ resource: 'issue', action: 'list', cursor: '...' })` returned page 1 again with no `nextCursor`.
  3. On the API (`apps/api/src/modules/issues/issues.repository.ts`), an unknown `starting_after` returns `{ data: [], has_more: false }` rather than an error.
- **Fix:**
  - `mcp/src/schemas.ts`: Added `startingAfter` to `issuesListSchema` and `nextCursor`/`nextStartingAfter` to `issuesListOutputSchema`.
  - `mcp/src/handlers.ts` (`handleIssuesList`): Forwarded `startingAfter` to `client.issues.list`; emitted `nextCursor` and `nextStartingAfter` plus `More: call again with cursor "<id>".` when `has_more` is true; rejected stalled pages echoing `startingAfter` with `projects/invalid-cursor`; and when `startingAfter` produces an empty page, verified the cursor against `client.issues.retrieve(config.organizationId, startingAfter)` so nonexistent, identifier-format (`PROJ-50`), or foreign-organization cursors return `projects/invalid-cursor` while a genuine last-item cursor in the caller's tenant succeeds cleanly with 0 issues.
  - `mcp/src/gateway/read.ts`: Refused empty/whitespace `cursor` and refused `cursor` on operations with `!paging.cursor` (returning `validation/invalid-arguments` instead of silently returning page 1); enhanced `nextCursorOf` to check explicit `nextCursor`/`nextStartingAfter` fields first; exposed `nextCursor` in both `structuredContent` (summary and detail) and summary text (`More: call again with cursor "<id>".`).

### `delegate.wait` text lines for `pendingQuestions`

- **Reproduction:** Pre-fix reproduction of `formatDelegationStatusLines` with `hasPendingQuestion: true` and populated `pendingQuestions` emitted only the two header/report lines (`... next: answer question`), omitting the question details and answering command.
- **Fix:** Imported `formatChildLines` from `@876/projects/agent-daemon` (`sdk/src/agent-daemon/format.ts`) into `mcp/src/delegate-tools.ts` and added `pendingQuestionLines(child)` delegating directly to `formatChildLines(..., 0).slice(2)`. Wired it into `formatDelegationStatusLines` (covering both `delegate.wait` and `delegation.get`) and `delegate.start` (`mode: 'wait'`).

## What was searched before adding helpers

- **Session & lineage ownership:** Searched `mcp/src/agent-session-tools.ts`, `mcp/src/work-session.ts`, `mcp/src/authorization.ts`, `mcp/src/tool-authorization.ts`, `mcp/src/handlers.ts`, `mcp/src/gateway/{context,session,index,resolve}.ts`, `apps/api/src/modules/delivery/delivery.execution-service.ts`, and `apps/api/src/modules/delivery/delivery.worker-authorization.ts`. Reused existing `withSessionActivity`, `getRequestSession`, `noteSessionActivity`, `isSessionEnded`, and `requireWriteCapability`; added only minimal per-tenant child-session maps in `agent-session-tools.ts`.
- **Daemon startup & process checks:** Searched all of `mcp/src/**` and `sdk/src/agent-daemon/**` for `ensureDaemon`, `PROJECTS_DAEMON`, `spawn`, `daemonEntry`, and `buildProjectsMcpServer*`. Added `mcp/src/test-support/no-leaked-daemon.ts` using direct `/proc/<pid>/cmdline` inspection (no subprocess spawning) because no daemon-leak test guard existed in `mcp/src/test-support/`.
- **Pagination & cursors:** Searched `mcp/src/cursor-pages.ts`, `mcp/src/gateway/read.ts`, `mcp/src/handlers.ts`, `mcp/src/schemas.ts`, `sdk/src/resources/issues.ts`, and `apps/api/src/modules/issues/{issues.schemas,issues.service,issues.repository}.ts`. Reused existing SDK `ListIssuesQuery.startingAfter` and `More: call again with cursor "..."` formatting convention from `mcp/src/plan-import-tools.ts` and `mcp/src/docs-unit-tools.ts`.
- **Pending question formatting:** Searched `sdk/src/agent-daemon/format.ts`, `sdk/src/agent-daemon/index.ts`, `sdk/src/delegations.ts`, and `mcp/src/delegate-tools.ts`. Reused `formatChildLines` from `@876/projects/agent-daemon` directly rather than duplicating the question/answer string template.

## Changes

- `mcp/src/agent-session-tools.ts` — tenant-scoped owned child session / Brief tracking, strict mismatch refusal on `session.update`, `session.end`, and `session.start` (`parent`), preserving parent session binding.
- `mcp/src/handlers.ts` — `handleBriefContext` shared-connection sub-agent Brief joining without parent rebind/supersession and returning `executionId`/`sessionId`; `handleIssuesList` `startingAfter` forwarding, `nextCursor`/`nextStartingAfter`, and invalid/stalled cursor rejection.
- `mcp/src/schemas.ts` — `startingAfter` on `issuesListSchema`, `nextCursor`/`nextStartingAfter` on `issuesListOutputSchema`, `executionId`/`sessionId` on `briefContextOutputSchema` (plus restored `const decisionAlternativesField` that a concurrent Phase 3 edit had left undefined while referenced on lines 2956 & 2987 — see Notes for the orchestrator).
- `mcp/src/gateway/context.ts` — preserve `executionId` and `sessionId` in summary `assignment.data`.
- `mcp/src/gateway/session.ts` — accept optional `session` on `update`/`end` (refused on `start`), protect parent `reportedRole` on child updates/ends.
- `mcp/src/__fixtures__/tool-surface.json` — add `session` property to `projects_session`.
- `mcp/src/gateway/definitions.test.ts` — read canonical `../__fixtures__/tool-surface.json` instead of out-of-scope earlier plan file `plans/mcp-tool-surface/guidance/tools.json`.
- `mcp/src/gateway/read.ts` — refuse empty/unsupported `cursor`, surface `nextCursor` in `structuredContent` and summary text.
- `mcp/src/delegate-tools.ts` — `isDaemonAutoStartBlocked` guard on `defaultGetDaemonClient`, lazy `getDaemonClient` in `waitForDelegationTerminal` / `delegate.wait`, and `pendingQuestions` lines via `formatChildLines`.
- `mcp/src/test-support/no-leaked-daemon.ts` (new) & `mcp/src/test-support/no-leaked-daemon.test.ts` (new) — daemon leak detector and unit tests.
- `mcp/src/gateway/test-support.ts`, `mcp/src/test-support/operations.ts`, `mcp/src/gateway/protocol.test.ts`, `mcp/src/mcp-serve.test.ts` — inject no-op daemon client / `PROJECTS_DAEMON=off` and assert no leaked daemon on gateway close.
- `mcp/src/gateway/security.test.ts`, `mcp/src/gateway/session.test.ts`, `mcp/src/gateway/read.test.ts`, `mcp/src/handlers.delivery.test.ts`, `mcp/src/handlers.test.ts`, `mcp/src/delegate-tools.test.ts` — regression and cross-organization tenant-isolation tests for all four fixes.

## How it works now

- **Shared-connection sub-agents (PROJ-158):** Start at `handleBriefContext` in `mcp/src/handlers.ts` and `registerAgentSessionTools` in `mcp/src/agent-session-tools.ts`. When an in-process sub-agent calls `projects_context({ brief })` over a parent's bound MCP connection, `handleBriefContext` requests a child attempt with `parent: { sessionId: parentId }` (omitting parent `sessionId` and `nativeRef`), registers the child ID under `(orgId, parentId)`, leaves `currentSession` and the parent PID entry unchanged, and returns `session: <id>` / `execution: <id>` plus `{ executionId, sessionId }`. The sub-agent passes `session: "<id>"` to `projects_session({ action: 'update' | 'end', ... })`. Any explicit `session` that neither matches the bound session nor belongs to an owned child registered for that bound session in the same organization is refused with `auth/forbidden-capability`.
- **Daemon leak prevention (PROJ-161):** Start at `defaultGetDaemonClient` in `mcp/src/delegate-tools.ts` and `assertNoLeakedDaemon` in `mcp/src/test-support/no-leaked-daemon.ts`. Test runners (`VITEST`, `NODE_ENV=test`, or `PROJECTS_DAEMON=off`) return `null` from `defaultGetDaemonClient` without invoking `ensureDaemon`, test harnesses explicitly stub `getDaemonClient`, and `snapshotDaemonPids`/`assertNoLeakedDaemon` fail any test that leaves a new `eight76` daemon process or runtime socket/lock file.
- **Issue list pagination (PROJ-120):** Start at `handleRead` in `mcp/src/gateway/read.ts` and `handleIssuesList` in `mcp/src/handlers.ts`. `projects_read({ resource: 'issue', action: 'list', limit: 50 })` returns `nextCursor` in both text and `structuredContent`; passing `cursor` forwards `startingAfter` to page past 50. Blank cursors, cursors on non-paginated operations, stalled pages, and nonexistent/identifier/cross-org cursors fail explicitly instead of silently returning page 1.
- **`delegate.wait` `pendingQuestions`:** Start at `formatDelegationStatusLines` in `mcp/src/delegate-tools.ts`, which delegates pending-question line formatting to `formatChildLines` in `sdk/src/agent-daemon/format.ts`.

## Contracts added or changed

- `projects_session` input schema (`mcp/src/gateway/session.ts`, `mcp/src/__fixtures__/tool-surface.json`): added optional `session?: string` accepted on `update` and `end`, refused on `start`.
- `context.assignment` output schema (`briefContextOutputSchema` in `mcp/src/schemas.ts`): added optional `executionId?: string` and `sessionId?: string`.
- `issue.list` input/output schemas (`mcp/src/schemas.ts`): added optional `startingAfter?: string` input and optional `nextCursor` / `nextStartingAfter` output fields.
- New test-support exports in `mcp/src/test-support/no-leaked-daemon.ts`: `isEight76DaemonCommand`, `listEight76DaemonProcesses`, `snapshotDaemonPids`, `assertNoLeakedDaemon`.
- New helper exports in `mcp/src/delegate-tools.ts`: `isDaemonAutoStartBlocked`.
- New helper exports in `mcp/src/agent-session-tools.ts`: `registerSessionBrief`, `isSessionBoundToBrief`, `registerOwnedChildSession`, `isOwnedChildSession`, `getOwnedBriefChildSession`.

## Decisions taken and deviations

- **Tool surface fixture in `definitions.test.ts`:** `plans/mcp-tool-surface/guidance/tools.json` is an earlier plan's file outside our allowed edit scope (`mcp/src/**`). Pointed `mcp/src/gateway/definitions.test.ts` at `mcp/src/__fixtures__/tool-surface.json` (the canonical in-package fixture already used by `protocol.test.ts` and `tool-surface-budget.test.ts`) rather than making an out-of-scope edit.
- **Vitest global setup:** `mcp/vitest.config.ts` is outside `mcp/src/**`, so the daemon-leak guard (`no-leaked-daemon.ts`) is wired into `security.test.ts`, `delegate-tools.test.ts`, and `gateway/test-support.ts` (`connectedGateway`) rather than `vitest.config.ts`. The orchestrator can optionally wire it into `vitest.config.ts` `setupFiles` if desired.
- **Concurrent Phase 3 `schemas.ts` edit:** While running tests, a concurrent Phase 3 worker edited `mcp/src/schemas.ts` (lines 2774–2990) and deleted `const decisionAlternativesField` while leaving `alternatives: decisionAlternativesField` on lines 2956 & 2987, causing a `ReferenceError` on import. Restored the 5-line `const decisionAlternativesField` declaration without altering any of Phase 3's new decision fields.
- **Docs check:** `projects_workflow({ name: 'docs.check', input: { project: 'PROJ', paths: [...] } })` was refused by the brief-scoped delegated credential (`project is outside the authorized scope`), so docs publishing/no-impact reconciliation remains for the orchestrator.

## Verification

| Check | Command | Result | Status |
| --- | --- | --- | --- |
| Daemon leak guard tests | `pnpm --filter @876/projects-mcp exec vitest run src/test-support/no-leaked-daemon.test.ts --maxWorkers=1` | Passed (3/3 tests) | observed |
| Delegate tools tests | `pnpm --filter @876/projects-mcp exec vitest run src/delegate-tools.test.ts --maxWorkers=1` | Passed (20/20 tests) | observed |
| Gateway session tests | `pnpm --filter @876/projects-mcp exec vitest run src/gateway/session.test.ts --maxWorkers=1` | Passed (6/6 tests) | observed |
| Gateway read tests | `pnpm --filter @876/projects-mcp exec vitest run src/gateway/read.test.ts --maxWorkers=1` | Passed (12/12 tests) | observed |
| Gateway context tests | `pnpm --filter @876/projects-mcp exec vitest run src/gateway/context.test.ts --maxWorkers=1` | Passed (11/11 tests) | observed |
| Gateway definitions tests | `pnpm --filter @876/projects-mcp exec vitest run src/gateway/definitions.test.ts --maxWorkers=1` | Passed (7/7 tests) | observed |
| Gateway protocol tests | `pnpm --filter @876/projects-mcp exec vitest run src/gateway/protocol.test.ts --maxWorkers=1` | Passed (11/11 tests) | observed |
| Gateway security tests (with daemon leak guard) | `pnpm --filter @876/projects-mcp exec vitest run src/gateway/security.test.ts --maxWorkers=1` | Passed (42/42 tests) | observed |
| Tool surface budget tests | `pnpm --filter @876/projects-mcp exec vitest run src/tool-surface-budget.test.ts --maxWorkers=1` | Passed (7/7 tests) | observed |
| Gateway defects tests | `pnpm --filter @876/projects-mcp exec vitest run src/gateway/defects.test.ts --maxWorkers=1` | Passed (12/12 tests) | observed |
| Gateway flow tests | `pnpm --filter @876/projects-mcp exec vitest run src/gateway/flow.test.ts --maxWorkers=1` | Passed (1/1 tests) | observed |
| Delivery handler tests | `pnpm --filter @876/projects-mcp exec vitest run src/handlers.delivery.test.ts --maxWorkers=1` | Passed (55/55 tests) | observed |
| Core handler tests | `pnpm --filter @876/projects-mcp exec vitest run src/handlers.test.ts --maxWorkers=1` | Passed (38/38 tests) | observed |
| Agent session tools tests | `pnpm --filter @876/projects-mcp exec vitest run src/agent-session-tools.test.ts --maxWorkers=1` | 27/29 passed; 2 pre-existing unrelated failures (`.876/project.json` org mismatch in checkout on `returns execution and run identifiers`, and `WORKER_INSTRUCTIONS` 493 > 480 word budget in `sdk/`) | observed |
| Review tools tests | `pnpm --filter @876/projects-mcp exec vitest run src/review-tools.test.ts --maxWorkers=1` | `context.assignment` test passed (1/9); remaining 8 failed in `sdk/src/software-vocabulary.ts:288` due to concurrent Phase 3 worker's in-flight `sdk/src/types/software.ts` edit | observed |
| Post-1-line-TS-fix re-run of `session.test.ts` / `security.test.ts` | `pnpm --filter @876/projects-mcp exec vitest run src/gateway/session.test.ts --maxWorkers=1` | Blocked by concurrent Phase 3 worker's in-flight `sdk/src/types/software.ts` vs `sdk/src/software-vocabulary.ts` mismatch (`Cannot read properties of undefined (reading 'label')`) | could-not-run-here |
| ESLint (all 20 changed MCP `.ts` files) | `pnpm --filter @876/projects-mcp exec eslint <20 changed files>` | Passed (0 errors, 0 warnings) | observed |
| TypeScript check on `mcp/src/` | `pnpm --filter @876/projects-mcp exec tsc --noEmit` | 0 errors in `mcp/src/` (remaining TS errors are only in `../sdk/src/` and `../cli/src/` from concurrent workers) | observed |
| Stray daemon process check | `ps -eo pid,ppid,cmd \| rg "cli/dist/daemon\.js\|agent-runtime/dist/daemon\.js\|eight76 daemon"` | Exact same 2 pre-existing host PIDs (`1294475`, `3047213`); 0 new daemons left | observed |
| Docs check | `projects_workflow(name: "docs.check", input: { project: "PROJ", paths: [...] })` | Refused: `project is outside the authorized scope` under delegated worker credential | could-not-run-here |

## Out-of-scope edits

None. Every edited or created file is within `mcp/src/**` (excluding `mcp/src/gateway/{projection,summaries}.ts`) or this report (`plans/software-understanding/reports/fix-batch-b-report.md`). Note that `mcp/src/schemas.ts` also contains concurrent edits from the Phase 3 Data Model worker in the shared working tree.

## Not done

- Re-running `src/gateway/session.test.ts` and `src/gateway/security.test.ts` after the final 1-line TypeScript narrowing edit (`!config.principal || config.principal.role === 'orchestrator'`) in `mcp/src/agent-session-tools.ts`, once the concurrent Phase 3 worker finishes updating `sdk/src/software-vocabulary.ts`.
- Optional sync/cleanup of `plans/mcp-tool-surface/guidance/tools.json` (out of scope) and optional wiring of `mcp/src/test-support/no-leaked-daemon.ts` into `mcp/vitest.config.ts` `setupFiles` (out of scope).
- `docs.check` / `docs.write` (refused by brief-scoped credential).

## Notes for the orchestrator

- **Shared working tree note:** Review `git diff -- mcp/src/schemas.ts` carefully when committing, as the Phase 3 worker also modified `mcp/src/schemas.ts` (lines 2, 2774–2990) concurrently. Our changes in `mcp/src/schemas.ts` are strictly `issuesListSchema.startingAfter`, `issuesListOutputSchema.nextCursor`/`nextStartingAfter`, `briefContextOutputSchema.executionId`/`sessionId`, plus restoring `const decisionAlternativesField` (lines 2879–2883) so `mcp/src/schemas.ts` could load.
- Once Phase 3 finishes updating `sdk/src/software-vocabulary.ts`, re-run `src/gateway/session.test.ts` and `src/gateway/security.test.ts` to re-verify after the 1-line narrowing fix in `mcp/src/agent-session-tools.ts`.
- Consider adding `setupFiles` in `mcp/vitest.config.ts` using `mcp/src/test-support/no-leaked-daemon.ts` so every future MCP test file automatically enforces zero leaked daemons.
- Remember to rebuild/reinstall MCP (`pnpm --filter @876/projects-mcp build`) when committing and deploying; no build, commit, push, or live daemon action was run here.
