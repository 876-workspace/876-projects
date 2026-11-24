# Fix Suites Report (`mcp`, `sdk`, `cli`)

- **Brief:** `fix-suites-81681c9c7b` (`impbrf_1bd98e5ca28c4f0b9e8f3781681c9c7b`)
- **Execution:** `agex_ba409d93b4c6437b96021e22f92ae056`
- **Branch:** `feature/software-understanding` (merge-base `38668ae4605d3ff77a7d0745a5ef9a2bdb6a144f`)
- **Working tree state:** Uncommitted changes only (no commit, push, branch switch, stash, or reset)

## Outcome

Fixed every branch-caused failure across `@876/projects-mcp`, `@876/projects`, and `@876/agent-runtime`, without deleting, skipping, or loosening any test assertion:

- **`@876/projects-mcp` full suite:** **PASS** — `101/101` files, `1008/1008` tests passed (exit `0`), including all 5 brief-listed MCP files plus `docs-unit-tools.test.ts` and a new PROJ-158 worker ambient-session isolation regression test, verified both normally and under a simulated polluted host environment (`CLAUDE_CODE_SESSION_ID`, `PROJECTS_RUN_ID`, and synthetic `HOME/.876/sessions`).
- **`@876/agent-runtime` (`cli`) full suite:** **PASS** — `117/117` files, `1388` passed | `1` pre-existing skipped (`1389` total), exit `0`.
- **`@876/projects` (`sdk`) full suite:** `221/222` files, `2239/2240` tests passed (exit `1`). All **3** branch-caused SDK failures are fixed; the **1** remaining failure (`src/client.test.ts > exposes the workflow automation namespaces`, `workflows.runFinalize`) is proven pre-existing on merge-base `38668ae4` (introduced by commit `a585b1c4`) and left untouched per the brief.
- **Typechecks (`NODE_OPTIONS=--max-old-space-size=4096`):** `@876/projects` exit `0`, `@876/projects-mcp` exit `0`, `@876/agent-runtime` exit `0`.

---

## Work Performed & Per-Failure Root Cause Analysis

### 1. `mcp/src/server.test.ts` (2 tests) — Stale count (`234` vs `260`) + missing Phase 3 tool/parameter descriptions

- **Cause:**
  1. Phase 3 added 26 knowledge operations (`statement.*`, `example.*`, `setting.*`, `lifecycle.*`, `glossary_term.*`, `behaviour_change.*`, `knowledge_source.*`), bringing `OPERATION_CATALOG` from 234 to 260 entries. `server.test.ts` had hardcoded `234` and a hardcoded 234-item operation name array.
  2. Once the count assertion passed, `server.test.ts`'s rich-metadata loop (`description.length > 40` and non-empty `.describe(...)` on every input property) exposed real production metadata gaps in the 26 new Phase 3 operations:
     - Five tools in `mcp/src/knowledge-tools.ts` had descriptions `<= 40` chars (`statement.history`: 39, `example.get`: 26, `lifecycle.list`: 40, `glossary_term.get`: 23, `behaviour_change.get`: 33).
     - The knowledge input/patch Zod schemas in `sdk/src/types/knowledge.ts` (`softwareStatementInputSchema`, `softwareStatementPatchSchema`, `softwareExampleInputSchema`, `softwareExamplePatchSchema`, `softwareSettingInputSchema`, `lifecycleDefinitionInputSchema`, `behaviourChangeInputSchema`, `behaviourChangePatchSchema`, `glossaryTermInputSchema`, `glossaryTermPatchSchema`, `knowledgeSourceInputSchema`) had no `.describe(...)` metadata on their properties.
- **Fix:**
  - `mcp/src/server.test.ts`: Derived expected operation count and sorted operation name list directly from `OPERATION_CATALOG` (no new hardcoded literal; exact catalog membership remains pinned in `mcp/src/operations/registry.test.ts`).
  - `mcp/src/knowledge-tools.ts`: Expanded the 5 short tool descriptions to informative `> 40`-char descriptions.
  - `sdk/src/types/knowledge.ts`: Added `.describe(...)` descriptions to every field of the knowledge input/patch schemas so both SDK consumers and MCP `projects_describe` schemas carry full parameter metadata.

### 2. `mcp/src/feature-policy.test.ts`, `mcp/src/tool-surface-budget.test.ts`, `mcp/src/gateway/context.test.ts`, `mcp/src/gateway/session.test.ts`, and `mcp/src/docs-unit-tools.test.ts` — Unisolated host `HOME` / harness env vars, `.876/project.json` mismatch (PROJ-137), and worker ambient-session hardening

- **Cause (reproduced 6/6 verbatim with a synthetic `HOME` + `CLAUDE_CODE_SESSION_ID`):**
  1. **Host session/env leakage and clobbering:** `mcp/vitest.config.ts` had no `setupFiles` isolating `HOME` or ambient harness/launcher env vars (`CLAUDE_CODE_SESSION_ID`, `CLAUDE_SESSION_ID`, `CODEX_THREAD_ID`, `PROJECTS_RUN_ID`, etc.). When tests ran inside an interactive Claude Code orchestrator session, `mcp/src/gateway/session.test.ts` called `projects_session start` (`id: 'agex_parent'`, `organizationId: 'org_test_123'`), which wrote directly to the host's live `$HOME/.876/sessions/<CLAUDE_CODE_SESSION_ID>.json` file (observed in `/root/.876/sessions/5aac8793-c2c1-5ff3-8542-487df384eaa6.json` containing `"harness":"gateway-test","organizationId":"org_test_123",...,"sessionId":"agex_parent"`). Once that file matched test org `org_test_123`, `withGatewaySession` -> `adoptSessionForRequest('org_test_123')` adopted `'agex_parent'` in every gateway test:
     - `mcp/src/feature-policy.test.ts` (`"refreshes changed features without sending a tools list notification"`): Under `vi.useFakeTimers()`, advancing timers by `60_000ms` caused `withGatewaySession` to invoke `touchActivity('agex_parent')`, whose 1500ms abort `setTimeout` and SDK retry `setTimeout` never fired under fake timers -> **5000ms timeout**.
     - `mcp/src/tool-surface-budget.test.ts` (`"starts every gateway result with its first line"`): Adopting `'agex_parent'` added unmocked `touchActivity`, `notices.list`, and `context.execution` calls with SDK retry backoff -> **5000ms timeout**.
     - `mcp/src/gateway/context.test.ts` (`"serves an orchestrator without a Brief..."` and `"resolves project, docs and guidance repoContract from .876/project.json..."`): Adopting `'agex_parent'` made `resolveCallerExecutionId` truthy, so `buildContext` invoked `stubs.execution` (`context.execution`), failing `expect(stubs.execution).not.toHaveBeenCalled()` in test 1 and returning `issue.projectId = 'prj_1'` overriding `.876/project.json`'s `'INV'` in test 2.
     - `mcp/src/gateway/session.test.ts` (`"returns what the session.end operation returns"` and `"accepts explicit session on update/end, refuses it on start, and enforces shared-connection isolation (PROJ-158)"`):
       - In `session.end` parity, `direct` (`callOperation`) ended `'ses_1'`, while `viaGateway` (`client.callTool`) ran `adoptSessionForRequest` and ended `'agex_parent'`, yielding `'agex_parent implementing completed'` vs `'ses_1 implementing completed'`.
       - In PROJ-158 isolation, `session.start` read `agex_parent` back from disk and called `client.agentSessions.retrieve('org_test_123', 'agex_parent')`, which hit the 404 `fetchMock` so `started.isError` became `true`.
     - `mcp/src/docs-unit-tools.test.ts` (`"checks hashes, classifies only when server profile is absent, and emits compact output"`): Ambient `PROJECTS_RUN_ID` from the worker launcher environment leaked into `docs.check`'s request body (`runId`).
  2. **Repo `.876/project.json` mismatch (PROJ-137):** `context.test.ts` and `tool-surface-budget.test.ts` ran with `process.cwd()` inside `/root/projects/876-projects/mcp`, so `readProjectManifest(process.cwd())` walked up to `/root/projects/876-projects/.876/project.json` (`org_fa2cfb0bce834ae6a6537830159e5f14` != `org_test_123`), injecting an unexpected `Warning: Project manifest (...)` block into tests that did not configure a manifest.
  3. **Production security audit (PROJ-158):** Auditing `mcp/src/agent-session-tools.ts`, `mcp/src/gateway/session.ts`, `mcp/src/gateway/index.ts`, and `mcp/src/handlers.ts` confirmed PROJ-158's shared-connection isolation logic itself had no regression, and surfaced one genuine production hardening gap: `withGatewaySession` in `mcp/src/gateway/index.ts` unconditionally called `adoptSessionForRequest(deps.config.organizationId)` even when `deps.config.principal?.grant.executionId` was already bound (and `adoptSessionForRequest` only skipped `readOpenStateSession` for `PROJECTS_EXECUTION_ID`, not `PROJECTS_CALLER_EXECUTION_ID`), allowing an inherited `CLAUDE_CODE_SESSION_ID` state file to override the `x-876-agent-session` header / activity ping for a delegated worker.
- **Fix:**
  - Added `mcp/src/test-support/setup-env.ts` and wired it via `setupFiles` in `mcp/vitest.config.ts`: clears ambient `PROJECTS_*`, `INIT_CWD`, and native harness env vars at module load (so `vi.unstubAllEnvs()` restores to the clean test baseline) and sets `HOME` to a fresh per-file temp directory removed in `afterAll`.
  - Updated `mcp/src/gateway/context.test.ts` and `mcp/src/tool-surface-budget.test.ts` `beforeEach`/`afterEach` to stub `process.cwd()` to a clean empty temp directory (removed in `afterEach`), isolating tests from `.876/project.json` without touching the manifest.
  - Hardened `mcp/src/gateway/index.ts` (`withGatewaySession` skips `adoptSessionForRequest` when `deps.config.principal?.grant.executionId` is bound) and `mcp/src/agent-session-tools.ts` (`adoptSessionForRequest` also checks `!env.PROJECTS_CALLER_EXECUTION_ID`).
  - Added regression test `"never adopts an ambient native session over a delegated worker principal"` in `mcp/src/gateway/session.test.ts`.

### 3. `sdk` failures (3 branch-caused fixed, 1 pre-existing reported with proof)

1. **`sdk/src/client.test.ts` — `"createProjectsClient exposes all resource namespaces"` (branch-caused, fixed):**
   - **Cause:** Phase 3 added `knowledge: createKnowledgeResource(runtime)` in `sdk/src/client.ts` without adding `'knowledge'` to the expected sorted key list in `sdk/src/client.test.ts`.
   - **Fix:** Added `'knowledge'` to the expected list in `sdk/src/client.test.ts`.
2. **`sdk/src/software-vocabulary.test.ts` — `"places every kind in one of five families"` (branch-caused, fixed):**
   - **Cause:** Phase 3 added 4 new `SOFTWARE_ENTITY_KINDS` (`'system'`, `'capability'`, `'setting'`, `'lifecycle'`) in `sdk/src/types/software.ts` and `sdk/src/software-vocabulary.ts` (15 -> 19 kinds), leaving the old `toHaveLength(15)` assertion stale.
   - **Fix:** Updated expected length to `19` and added explicit family assertions for the 4 new kinds (`system` -> `product`, `capability` -> `product`, `setting` -> `behaviour`, `lifecycle` -> `behaviour`).
3. **`sdk/src/types.test.ts` — `"projectSchema accepts a valid project payload"` (branch-caused, fixed):**
   - **Cause:** Phase 3 added `visibility: projectVisibilitySchema.default('organization')` to `projectSchema` in `sdk/src/types.ts`, so parsing a fixture without `visibility` outputs `visibility: 'organization'`, failing deep equality against the old fixture.
   - **Fix:** Added `visibility: 'organization'` to the `project` fixture in `sdk/src/types.test.ts`.
4. **`sdk/src/client.test.ts` — `"exposes the workflow automation namespaces"` (PRE-EXISTING, not edited):**
   - **Failure:** `Object.keys(client.workflows).sort()` returns `['getBlueprint', 'putBlueprint', 'runFinalize']`, expected `['getBlueprint', 'putBlueprint']`.
   - **Baseline proof (read-only via `git show` on merge-base `38668ae4605d3ff77a7d0745a5ef9a2bdb6a144f`, no checkout/stash):**
     - `git merge-base --is-ancestor a585b1c4 38668ae4605d3ff77a7d0745a5ef9a2bdb6a144f` -> exit `0` (`a585b1c4` is an ancestor of merge-base `38668ae4`).
     - `git show 38668ae4605d3ff77a7d0745a5ef9a2bdb6a144f:sdk/src/resources/workflows.ts` defines `runFinalize(...)` at lines 63–77 (introduced in commit `a585b1c4` `"feat(delivery): run finalize, cleanup receipt, immutable completed plans (phase 2)..."`).
     - `git show 38668ae4605d3ff77a7d0745a5ef9a2bdb6a144f:sdk/src/client.test.ts` lines 226–229 asserts `expect(Object.keys(client.workflows).sort()).toEqual(['getBlueprint', 'putBlueprint'])` without `'runFinalize'`.
     - Neither `sdk/src/resources/workflows.ts` nor this test was modified by `feature/software-understanding`.

### 4. `cli` (`@876/agent-runtime`) failures (2 files / 8 tests, all branch-caused, fixed)

1. **`cli/src/daemon/__tests__/fleet-acceptance.usage.integration.test.ts` (U1, U2, U3, U4b) and `cli/src/daemon/__tests__/incident-replay.integration.test.ts` (4, 5, 10) — `projects.delivery.delegations.list is not a function`:**
   - **Cause:** Phase 1 (PROJ-136, commit `5ed284fb`) added a `projects.delivery.delegations.list(organizationId, execution.parentExecutionId, { taskId: executionId })` lookup inside `startDelegation` (`cli/src/daemon/delegations.ts:444`) so `--after` dependencies are always honored. Both integration tests cast partial mock objects `as unknown as DelegationApi` that stubbed `delegations.create` but omitted `delegations.list`.
   - **Fix:** Added `list: async () => ok({ data: [] })` to `delegations` in the mock `DelegationApi` factories in both integration test files (no production optional-chaining workaround).
2. **`cli/src/daemon/__tests__/incident-replay.integration.test.ts` — `"7. a worker that never connects is not killed at the startup window"`:**
   - **Cause:** Phase 1 (PROJ-128, commit `5ed284fb`; documented in `plans/software-understanding/reports/01-workers-survive-report.md` lines 17 and 89 and `cli/src/daemon/classify.ts` lines 25–29) intentionally changed `finalizeEntry` (`cli/src/daemon/engine.ts:1619-1627`) so an unconnected worker that runs past `startupWindowMs` and exits cleanly (`exitCode === 0`) sets `worked: true` and settles as `runtimeStatus: 'exited'` rather than falsely reporting `startup_failed`. Test 7 launched `never-connect-sleep.mjs` with `FAKE_SLEEP_MS: '1500'` and `startupWindowMs: 150` (exiting 0 after 1500ms) and waited for `startup_failed`, which timed out because it intentionally settled as `exited`.
   - **Fix:** Updated test 7 to keep its exact "not killed at the startup window" assertions (`startupUnconfirmed: true`, `phase: 'running'`, zero `startup_failed`), assert the intended PROJ-128 outcome (`agex_7` settles as `exited` with zero `startup_failed`), and additionally launch `agex_7b` (`FAKE_SLEEP_MS: '20'`, exiting before `startupWindowMs` without work) to assert that `startup_failed` still fires for genuine pre-window non-connecting exits.

---

## Changes

- `mcp/vitest.config.ts` — registered `setupFiles: ['./src/test-support/setup-env.ts']`.
- `mcp/src/test-support/setup-env.ts` — new Vitest setup isolating `HOME` and stripping host `PROJECTS_*`, `INIT_CWD`, and native harness session env vars.
- `mcp/src/server.test.ts` — derived expected operation count and sorted list from `OPERATION_CATALOG`.
- `mcp/src/knowledge-tools.ts` — expanded 5 tool descriptions (`statement.history`, `example.get`, `lifecycle.list`, `glossary_term.get`, `behaviour_change.get`) above 40 characters.
- `mcp/src/gateway/context.test.ts` — isolated default `process.cwd()` to an empty temp dir per test (cleaned in `afterEach`) to prevent leaking `.876/project.json`.
- `mcp/src/tool-surface-budget.test.ts` — isolated default `process.cwd()` to an empty temp dir per test (cleaned in `afterEach`).
- `mcp/src/gateway/index.ts` — skipped ambient `adoptSessionForRequest` when `deps.config.principal?.grant.executionId` is bound.
- `mcp/src/agent-session-tools.ts` — skipped `readOpenStateSession` in `adoptSessionForRequest` when `PROJECTS_CALLER_EXECUTION_ID` is set.
- `mcp/src/gateway/session.test.ts` — added regression test verifying a delegated worker principal never adopts an ambient `CLAUDE_CODE_SESSION_ID` session.
- `sdk/src/types/knowledge.ts` — added `.describe(...)` descriptions to all fields on knowledge input/patch Zod schemas.
- `sdk/src/client.test.ts` — added `'knowledge'` to expected `createProjectsClient` namespaces.
- `sdk/src/software-vocabulary.test.ts` — updated `SOFTWARE_ENTITY_KINDS` length assertion `15 -> 19` and checked family mappings for `system`, `capability`, `setting`, `lifecycle`.
- `sdk/src/types.test.ts` — added `visibility: 'organization'` to the `projectSchema` test fixture.
- `cli/src/daemon/__tests__/fleet-acceptance.usage.integration.test.ts` — stubbed `delegations.list` in `fakeDelegationApi`.
- `cli/src/daemon/__tests__/incident-replay.integration.test.ts` — stubbed `delegations.list` in the managed delegation fake API; updated test 7 to cover both PROJ-128 clean post-window `exited` and pre-window `startup_failed`.

## How It Works Now

- Every `@876/projects-mcp` test file runs in an isolated per-file temp `HOME` with host harness/launcher env vars cleared before module load, so running MCP tests inside Claude Code, Codex, or a delegated worker can neither inherit nor overwrite live host session state in `~/.876/sessions/`.
- `withGatewaySession` never overrides a server-verified delegated worker (`principal.grant.executionId`) or `PROJECTS_CALLER_EXECUTION_ID` with an ambient native session file on disk.
- Every registered operation in `OPERATION_CATALOG` (260 total, including all 26 Phase 3 knowledge operations) carries a `> 40`-char tool description and non-empty JSON Schema descriptions on all input properties.
- CLI integration tests provide `delegations.list` matching the PROJ-136 `startDelegation` contract and verify both the PROJ-128 clean-exit-after-startup-window (`exited`) and pre-window (`startup_failed`) behaviours.

---

## Verification

All commands ran sequentially (`--maxWorkers=1`, `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID`, no dev server, no migration, no installs).

| Command | Exit | Observed Result |
| --- | --- | --- |
| Polluted-env reproduction (before fix): `HOME=$TMPHOME CLAUDE_CODE_SESSION_ID=sim-claude-1 ../node_modules/.bin/vitest run --maxWorkers=1 src/feature-policy.test.ts src/tool-surface-budget.test.ts src/gateway/context.test.ts src/gateway/session.test.ts` | `1` | Reproduced all 6 failures across all 4 files (4 failed files, 6 failed / 21 passed tests) |
| Polluted-env verification (after fix): `HOME=$TMPHOME CLAUDE_CODE_SESSION_ID=sim-claude-1 PROJECTS_RUN_ID=imprun_ambient ../node_modules/.bin/vitest run --maxWorkers=1 src/server.test.ts src/feature-policy.test.ts src/tool-surface-budget.test.ts src/gateway/context.test.ts src/gateway/session.test.ts src/docs-unit-tools.test.ts` | `0` | **PASS** — `6/6` files, `58/58` tests passed; synthetic `$TMPHOME/.876/sessions/sim-claude-1.json` untouched |
| `pnpm --filter @876/projects-mcp exec eslint src/knowledge-tools.ts src/server.test.ts src/test-support/setup-env.ts src/gateway/context.test.ts src/tool-surface-budget.test.ts src/gateway/index.ts src/agent-session-tools.ts src/gateway/session.test.ts` | `0` | **PASS** — 0 errors, 0 warnings |
| `pnpm --filter @876/projects exec eslint src/types/knowledge.ts src/client.test.ts src/software-vocabulary.test.ts src/types.test.ts` | `0` | **PASS** — 0 errors, 0 warnings |
| `pnpm --filter @876/agent-runtime exec eslint src/daemon/__tests__/fleet-acceptance.usage.integration.test.ts src/daemon/__tests__/incident-replay.integration.test.ts` | `0` | **PASS** — 0 errors (1 pre-existing warning on untouched line 53 `node`) |
| `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/projects typecheck` | `0` | **PASS** — 0 errors |
| `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/projects-mcp typecheck` | `0` | **PASS** — 0 errors |
| `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/agent-runtime typecheck` | `0` | **PASS** — 0 errors |
| `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID pnpm --filter @876/projects-mcp exec vitest run --maxWorkers=1` | `0` | **PASS** — `101 passed (101)` files, `1008 passed (1008)` tests (381.64s) |
| `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID pnpm --filter @876/agent-runtime exec vitest run --maxWorkers=1` | `0` | **PASS** — `117 passed (117)` files, `1388 passed \| 1 skipped (1389)` tests (216.81s) |
| `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID pnpm --filter @876/projects exec vitest run --maxWorkers=1` | `1` | `221 passed \| 1 failed (222)` files, `2239 passed \| 1 failed (2240)` tests (122.42s) — sole failure is proven pre-existing `src/client.test.ts > exposes the workflow automation namespaces` (`runFinalize` from pre-branch commit `a585b1c4`) |

---

## Not Done

- **Pre-existing SDK test left untouched:** Did not edit `sdk/src/client.test.ts > exposes the workflow automation namespaces` (`runFinalize`) because it predates this branch (proven on merge-base `38668ae4` / commit `a585b1c4`).
- **Host session file outside repo left untouched:** Did not modify `/root/.876/sessions/5aac8793-c2c1-5ff3-8542-487df384eaa6.json` (which was overwritten during an earlier unisolated test run inside Claude Code).
- **Manifest left untouched:** Did not modify `.876/project.json` (PROJ-137).
- **Prohibited operations not performed:** Did not commit, push, switch branches, stash, reset, run migrations, run builds/installs, start dev servers, or run API/web test suites or typechecks.

## Notes for the Orchestrator

- **Important:** Your live Claude Code session state file `/root/.876/sessions/5aac8793-c2c1-5ff3-8542-487df384eaa6.json` was overwritten by an earlier unisolated run of `mcp/src/gateway/session.test.ts` with `"harness":"gateway-test","organizationId":"org_test_123","sessionId":"agex_parent"`. Our new `mcp/src/test-support/setup-env.ts` prevents tests from ever touching host `~/.876` again, but you should repair or clear that host session state file before relying on hooks for your current Claude Code session.
- **Installed MCP binary outdated:** `projects_session update` returned `Error [projects/client-outdated]` against the live Projects API (expected until `pnpm agent-tools:build` is run per handoff notes).
- **Pre-existing SDK test:** If you also want `sdk` exit `0` on this branch despite it being pre-existing on `main`, adding `'runFinalize'` to `sdk/src/client.test.ts:227` is a 1-line fix.
