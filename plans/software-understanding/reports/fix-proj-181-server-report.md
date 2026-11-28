# PROJ-181 (server part): observing a worker never needs work authorization

## Outcome

Completed. Removed work-authorization gating from runtime observer registration and telemetry binding, preserved all tenant and identity isolation checks, deleted the now-dead second authorization helper (`runtime.work-authorization.service.ts`) and `recordAuthorizedWork` helpers, and verified the runtime unit suite (`15/15` files, `129/129` tests) and `test:delivery-db` (`21/21` files, `183/183` tests) on the isolated `127.0.0.1:55438/delivery_test` database. Work-mutation authorization in `apps/api/src/modules/harness-sessions/work-authorization.service.ts` is unchanged.

## Refusing Paths Found

Every observation, telemetry, heartbeat, OTLP, binding, and session lifecycle path in `apps/api/src/modules/runtime/` and `apps/api/src/modules/harness-sessions/` was audited. Refusals for missing work authorization existed exclusively in the observer-registration flow:

1. `apps/api/src/modules/runtime/runtime.observer.service.ts:87-88` — `registerObserver` invoked `authorizeTelemetryWork(organizationId, body)` before creating/resuming the observer and aborted on any authorization error.
2. `apps/api/src/modules/runtime/runtime.observer.service.ts:147-154` and `187-194` — `registerObserver` invoked `bindAdmittedObserver(...)` on resume and create, coupling binding to `authorizeTelemetryWork`'s admission result and writing `metadata.authorizedWork`.
3. `apps/api/src/modules/runtime/runtime.work-authorization.service.ts:226-237` — **Primary PROJ-181 refusal:** `authorizeTelemetryWork` called `checkWorkAuthorizationEligibility(authorization.data.permission)` and refused with `403` `projects/authorization-denied` (`description: "Session ${sessionId} has no eligible work authorization for ${authParam}."`) whenever the calling harness session (and its parent, if any) had no eligible work-authorization events.
4. `apps/api/src/modules/runtime/runtime.work-authorization.service.ts:238-247` — Refused with `403` `projects/authorization-denied` when `eligibility.requiresRun && !input.executionId`.
5. `apps/api/src/modules/runtime/runtime.work-authorization.service.ts:186-225` — Queried `currentAuthorization` (child and parent) and recorded delegated work-authorization events during observer registration, refusing with `projects/authorization-context-unavailable` on session/issue authorization-context mismatches.
6. `apps/api/src/modules/runtime/runtime.work-authorization.service.ts:49-57` — Refused observer registration with `projects/authorization-context-unavailable` if `execution.data.status` was not `'queued'` or `'running'`.
7. `apps/api/src/modules/runtime/runtime.work-authorization.service.ts:58-73`, `85-184`, and `248-257` — Fetched parent execution for work-authorization inheritance, created/bound a `HarnessSession` onto the Execution, required `harnessSessionId`/`issueId`, required `session.status === 'active'`, and checked `execution.data.harnessSessionId` against the child observer's native session fields even when `harnessSessionId` was not supplied by the caller.
8. `apps/api/src/modules/runtime/runtime.work-authorization.service.ts:322-333` — `bindAdmittedObserver` wrote `metadata.authorizedWork` via `recordAuthorizedWork` (`apps/api/src/modules/harness-sessions/harness-session.service.ts:249-265` and `harness-session.repository.ts:5-16`), which had no other callers or readers in the codebase.

Confirmed clean (no work-authorization gating):
- `apps/api/src/modules/runtime/runtime.observer-auth.ts` (`requireRuntimeObserver` — validates observer credential only)
- `apps/api/src/modules/runtime/runtime.observer.service.ts` (`recordObserverHeartbeat`, `mintObserverCredential`, `validateObserverCredential`, `revokeObserverCredential`)
- `apps/api/src/modules/runtime/runtime.binding.service.ts` (`resolveIngestBinding`, `claimBindingForExecution`)
- `apps/api/src/modules/runtime/runtime.ingest.service.ts` (`ingestRuntimeEvents`)
- `apps/api/src/modules/runtime/runtime.otlp.service.ts` (`receiveOtlp`)
- `apps/api/src/modules/runtime/runtime.projection.service.ts`, `runtime.timeline.service.ts`, `runtime.rollup.service.ts`
- `apps/api/src/modules/harness-sessions/harness-session.service.ts` (`createOrResumeSession`, `retrieveSession`, `completeSession`, `resolveTenantSession`)

## Failing-First Reproduction Test

Added `delegated child observation without work authorization > registers an observer and ingests telemetry when the calling harness session has no authorization events` in `apps/api/src/modules/runtime/__tests__/runtime.observer.service.test.ts` before editing any production code.

Running it against the unmodified code reproduced the exact observed refusal:

- Command: `pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts --maxWorkers=1 src/modules/runtime/__tests__/runtime.observer.service.test.ts`
- Observed failure (exit 1, 14 passed / 1 failed):
  ```
  AssertionError: expected { …(5) } to be null
  + Received:
  {
    "code": "projects/authorization-denied",
    "description": "Session hses_child has no eligible work authorization for executionId.",
    "httpStatus": 403,
    "message": "Current session permission for executionId \"agex_child\" does not authorize this work mutation.",
    "param": "executionId",
  }
  ```

## Work Performed & Changes

1. **`apps/api/src/modules/runtime/runtime.observer.service.ts`**
   - Replaced `authorizeTelemetryWork` and `bindAdmittedObserver` with two focused internal helpers (`validateObserverTarget` and `bindRegisteredObserver`) directly in `runtime.observer.service.ts` (no second authorization helper).
   - `validateObserverTarget` checks only tenant existence and identity consistency before touching observers or bindings:
     - When `body.executionId` is provided: verifies the Execution and its Run exist in the caller's tenant (`retrieveExecution`, `retrieveRun`), enforces `body.projectId === run.data.projectId` when `body.projectId` is supplied, and enforces `nativeHarnessKey(execution.data.harnessKey) === body.harnessKey` when `execution.data.harnessKey` is set. Does not require `queued`/`running` status, does not inspect parent executions, and never queries or writes work authorization.
     - When `body.harnessSessionId` is provided: verifies the HarnessSession exists in the caller's tenant (`retrieveSession`), and rejects mismatches on `externalSessionId`, `projectId` (against `body.projectId` and `execution`'s Run `projectId`), and `harnessKey` with `403` `projects/runtime-cross-session-denied` and field attribution (`param`).
   - `bindRegisteredObserver` resolves the ingest binding (forwarding `machineId` and `harnessVersion`) when `body.executionId` or `body.harnessSessionId` is supplied, and calls `claimBindingForExecution` when `body.executionId` is supplied (passing `body.harnessKey` as fallback if `execution.data.harnessKey` is unset). Never calls `recordAuthorizedWork`.
2. **`apps/api/src/modules/runtime/runtime.binding.service.ts`**
   - Added optional 4th parameter `fallbackHarnessKey?: string` to `claimBindingForExecution` so executions created with `harnessKey: null` can still claim their observer binding using the registered observer's validated `harnessKey`, while preserving existing rejection behavior when neither is present.
3. **Deleted dead code:**
   - Removed `apps/api/src/modules/runtime/runtime.work-authorization.service.ts` (sole caller was `runtime.observer.service.ts`; not re-exported by `runtime/index.ts`).
   - Removed dead `recordAuthorizedWork` from `apps/api/src/modules/harness-sessions/harness-session.service.ts` and `apps/api/src/modules/harness-sessions/harness-session.repository.ts` (no remaining callers anywhere in the repository).
4. **Tests:**
   - Migrated all behavioral coverage from the removed `apps/api/src/modules/runtime/__tests__/runtime.work-authorization.service.test.ts` directly onto `registerObserver` in `apps/api/src/modules/runtime/__tests__/runtime.observer.service.test.ts` (with the obsolete work-authorization refusal replaced by assertions proving observation succeeds without calling `currentAuthorization` or `recordAuthorization`), plus new coverage for:
     - Delegated child Execution with calling harness session having zero authorization events registering an observer, minting a credential, and ingesting telemetry onto `agex_child`.
     - Delegated child Execution whose stored `harnessSessionId` belongs to a parent harness, with `harnessKey: null` and terminal status `completed`, registering an observer and ingesting telemetry.
     - Session-scoped observer registration without an Execution or work authorization.
     - Forwarding `machineId` and `harnessVersion` to both ingest binding and claimed Execution binding.
     - Cross-tenant Execution and HarnessSession rejection (`projects/execution-not-found`, `projects/harness-session-not-found`) and cross-session/cross-project/cross-harness identity rejections (`projects/runtime-cross-session-denied`) before any observer or binding is created.
   - Added `fallbackHarnessKey` coverage in `apps/api/src/modules/runtime/__tests__/runtime.binding.service.test.ts`.
   - Kept `apps/api/src/modules/harness-sessions/work-authorization.service.ts`, `work-authorization.repository.ts`, and `apps/api/src/modules/harness-sessions/__tests__/work-authorization.service.test.ts` completely untouched.

## How It Works Now

Registering a runtime observer via `POST /v1/organizations/:organizationId/runtime/observers` (`registerObserver`) validates only:
1. Valid operator credential/module access (route middleware) and an enabled tenant (`resolveEnabledTenant`).
2. Target existence in that tenant (`retrieveExecution` + `retrieveRun` for `executionId`; `retrieveSession` for `harnessSessionId`).
3. Identity consistency (`projectId`, `harnessKey`, `externalSessionId` across observer/execution/session, plus existing observer conflict checks).

It then creates or resumes the observer, resolves the ingest binding, and claims the binding for `executionId` when present. Subsequent credential minting, heartbeats, `/runtime/events` ingest, and `/runtime/otlp` ingest continue to enforce observer-credential validity, tenant isolation, and session/project/harness matching without any work-authorization check. Work-mutation authorization (`POST/GET /delivery/harness-sessions/:sessionId/authorization`, `currentAuthorization`, `recordAuthorization`) remains unchanged.

## Verification

| Check | Command | Result | Status |
| --- | --- | --- | --- |
| Failing-first reproduction (before fix) | `pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts --maxWorkers=1 src/modules/runtime/__tests__/runtime.observer.service.test.ts` | Exit 1 (`14 passed, 1 failed` with `projects/authorization-denied` / `"Session hses_child has no eligible work authorization for executionId."`) | observed |
| Dead-code reference check | `rg -n "authorizeTelemetryWork\|bindAdmittedObserver\|recordAuthorizedWork\|runtime\.work-authorization\|authorization-denied" apps/api/src/modules/runtime/ apps/api/src/modules/harness-sessions/` | 0 matches | observed |
| Runtime + harness-sessions unit suites (via `eight76 heavy`) | `eight76 heavy --class test --key proj-181-server-verify -- bash -lc 'env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts --maxWorkers=1 src/modules/runtime src/modules/harness-sessions ...'` | Passed: `15/15` test files, `129/129` tests (`42.23s`). Note: the chained second command lost its `eight76 heavy` lease (`exit 75`) mid-run and was re-run individually below. | observed |
| Delivery DB integration suite (`127.0.0.1:55438/delivery_test`, via `eight76 heavy`) | `eight76 heavy --class test --key proj-181-delivery-db -- env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID pnpm --filter @876/projects-api exec vitest run --config vitest.delivery-db.config.ts --maxWorkers=1` | Passed: `21/21` test files, `183/183` tests (`184.19s`, exit 0) | observed |
| ESLint on changed files | `pnpm --filter @876/projects-api exec eslint --config eslint.config.mjs src/modules/runtime/runtime.observer.service.ts src/modules/runtime/runtime.binding.service.ts src/modules/runtime/__tests__/runtime.observer.service.test.ts src/modules/runtime/__tests__/runtime.binding.service.test.ts src/modules/harness-sessions/harness-session.service.ts src/modules/harness-sessions/harness-session.repository.ts` | Exit 0 (`0 errors`, 1 pre-existing warning on unused `credentialId` at `runtime.observer.service.ts:365`) | observed |
| Prettier format check on changed files | `pnpm exec prettier --check apps/api/src/modules/runtime/runtime.observer.service.ts apps/api/src/modules/runtime/runtime.binding.service.ts apps/api/src/modules/runtime/__tests__/runtime.observer.service.test.ts apps/api/src/modules/runtime/__tests__/runtime.binding.service.test.ts apps/api/src/modules/harness-sessions/harness-session.service.ts apps/api/src/modules/harness-sessions/harness-session.repository.ts` | Exit 0 (`All matched files use Prettier code style!`) | observed |
| API TypeScript typecheck | `pnpm --filter @876/projects-api typecheck` (default heap & `NODE_OPTIONS=--max-old-space-size=3072`), `eight76 heavy --class check`, and scoped `tsc --noEmit` on changed files | V8 heap OOM (`exit 134` at 2 GB and 3 GB due to Prisma 7 generated client types); `eight76 heavy --class check` stayed queued waiting for `2560 MB` (`2478 MB` available) and was cancelled | could-not-run-here |

## Not Done & Notes for the Orchestrator

- **876 MCP availability during work:** `projects_read(resource: "issue", refs: ["PROJ-181"], view: "detail")` returned `PROJ-181: not found.` and `projects_context` reported `Project`, `Run`, and `Docs` sections unavailable under the delegated credential (`The delegated credential cannot perform this operation.`). Per instructions, work continued without blocking and no MCP writes other than session/report were made (therefore `docs.check` / `docs.write` were not invoked; project settings also have `docs gate: off` and no docs requirements were predicted for these paths).
- **Typecheck:** Full `apps/api` `tsc --noEmit` exceeded 3 GB V8 heap on this 8 GB host under concurrent fleet load; run `pnpm --filter @876/projects-api typecheck` on a host with ≥4 GB free heap before merge.
- **No out-of-scope edits:** Only files under `apps/api/src/modules/runtime/`, `apps/api/src/modules/harness-sessions/`, and this report were touched. No commits, pushes, branch switches, or DB/env changes were made.

876 execution report submitted via `execution.report` (status `final`, result `completed`) for session `agex_1051ad294bb7400ba3804dd561878b75` on Brief `impbrf_3a6891f425f74aaaa197a4ae9f1c16bb`.
