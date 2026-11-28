# Review of the PROJ-181 server fix (uncommitted), then fixes

**Verdict: accept, with one Should-fix now fixed.** Observing a worker no longer needs work authorization, tenant and identity checks hold, and work-mutation authorization is untouched. One gap remained: telemetry for an ended Execution still advanced its `lastServerActivityAt`, which moves the Run recovery clock. That is now fixed and tested. No Blockers.

## Outcome

Reviewed `git diff -- apps/api/src/modules/runtime apps/api/src/modules/harness-sessions`, plus the deleted `runtime.work-authorization.service.ts` and its test (`git show HEAD:…`). Found 0 Blockers, 1 Should fix (fixed, with a failing-first test) and 3 Nits (left as they are). The runtime and harness-sessions unit suites and `test:delivery-db` pass.

## Findings

### Should fix 1: ended Executions still get their activity advanced (fixed)
- `apps/api/src/modules/runtime/runtime.repository.ts:906` (`touchExecutionActivityIfStale`), called from `runtime.ingest.service.ts:412`.
- Registration now accepts an Execution in any status (the brief allows this, and the test `…or the execution already completed` covers it). Any work-evidence event then ran `updateMany` on the Execution with no status filter.
- Failure scenario: a child Execution reaches `completed`, and its harness keeps emitting `tool.*` events, or a late daemon registers against it. Its `lastServerActivityAt` keeps advancing. `runtimeRecoveryClock` (`delivery/delivery.lifecycle.ts:126`) takes evidence from every Execution in the Run, including ended ones (`delivery.finalization-repository.ts:180-200`). The Run's interruption and recovery are therefore delayed for as long as the ended worker keeps sending events. The live view's "last activity" (`agent-session.mapper.ts:328`) also keeps moving on an ended row. Status itself never changes: this is the only runtime or harness-sessions write to `projects_executions` (grep shown under Verification), and it never touched `status`.
- The other heartbeat paths already refuse this: `delivery.repository.ts:3874` and `run-task.attempt.repository.ts:130` touch only `status = 'running'`.

### Nit 1: `fallbackHarnessKey` as a fourth positional parameter
- `runtime.binding.service.ts:176`. It works, has exactly one caller (`runtime.observer.service.ts` `bindRegisteredObserver`) and is tested (`runtime.binding.service.test.ts` "uses observer fallbackHarnessKey…").
- A bare optional string at the call site (`…, body.harnessKey)`) does not say what it is. A named option such as `{ observerHarnessKey }` would read better. This is cosmetic, so it is left unchanged.

### Nit 2: `protectedMetadata` still guards `authorizedWork`
- `harness-sessions/harness-session.service.ts:43-45`. Nothing writes or reads `metadata.authorizedWork` any more (repository-wide grep: only this guard). The guard is now dead, but it is harmless and only stops clients from planting the key. It is left in place.

### Nit 3: harness sessions with null identity fields are accepted
- `runtime.observer.service.ts:127-166`. The old code refused a session whose `harnessKey` was null (`!session.data.harnessKey`), and it also refused an inactive session. The new code skips each identity comparison when the stored field is null and accepts any status.
- This stays within the tenant: `retrieveSession(organizationId, …)` is tenant-scoped. It matches the owner's rule that observation is a record. The cross-session, cross-project and cross-harness mismatches on non-null fields are still refused with `projects/runtime-cross-session-denied` and are tested.

## Review items checked with no finding

1. **The rule holds.** `registerObserver` now calls only `validateObserverTarget`, which checks existence and identity, and `bindRegisteredObserver`. No runtime or harness-sessions file references `currentAuthorization`, `recordAuthorization`, `checkWorkAuthorizationEligibility` or `authorization-denied`. Heartbeats, credentials, `/runtime/events` and OTLP never had an authorization check. `harness-sessions/work-authorization.service.ts`, its repository, its routes and `__tests__/work-authorization.service.test.ts` are unchanged in the diff. The MCP work-authorization path (`/root/wt/agent-tools-main/mcp/src/work-session.ts:100`) resolves its own `work-authorization:<native>:<project>` HarnessSession and never used `execution.harnessSessionId` or the deleted service, so its behaviour is unchanged.
2. **Nothing else was lost with the deleted service.**
   - The deleted code created a `runtime:<harness>:<native>` HarnessSession and wrote it onto `execution.harnessSessionId`. It did this only when the Execution had none, and only after authorization was admitted.
   - Readers of `execution.harnessSessionId` are listed below. None needs the link the deleted code wrote:
     - `delivery.context-service.ts:467` only displays it.
     - The heartbeat at `delivery.repository.ts:3884` and `run-task.attempt.repository.ts:139` bumps `lastSeenAt` on that session, which nothing reads.
     - `agent-capture.reconciliation-service.ts:35` looks for transcripts on that session. No capture path ever writes to a `runtime:`-sourced session (grep: no other `runtime:` sourceRef producer).
     - `delivery.usage.ts:592` reads `harnessSession.userId`, which a runtime-created session never set.
     - `delivery.repository.ts:3714` compares predecessor and candidate session ids, which delegation already sets.
   - The parent link needs no restoring: delegated children inherit `harnessSessionId` from the caller when they are created (`delivery.execution-service.ts:1848`), not through observer registration.
   - The old binding claim passed `input.harnessSessionId`, not the created session, so the runtime binding never carried that link either.
   - Run membership, `parentExecutionId` lineage and the hooks (`cli/src/integration/hook-run.ts`) work on Execution ids only. The daemon tap registers with `executionId` and no `harnessSessionId` (`cli/src/daemon/engine.ts:855`).
   - Nothing was restored.
3. **Ended Executions.** Status cannot change: the runtime path imports only `retrieveExecution` and `retrieveRun` from delivery, and its only Execution write is the activity touch. Heartbeats and activity are fixed by Should fix 1. Projection rows (`foldEventIntoProjection`) are still written for ended Executions as records.
4. **Tenancy and identity.**
   - `retrieveExecution`, `retrieveRun`, `retrieveSession` and `claimBindingForExecution` are all called with the caller's `organizationId`, and observer lookups use `tenantId`.
   - The test "keeps tenant and identity checks…" covers an unknown or foreign Execution and session (`execution-not-found`, `harness-session-not-found`), plus project, harness and externalSessionId mismatches. It also asserts that no observer or binding is created on a refusal.
   - The new execution `harnessKey` check is not a new refusal in practice. Before the change, a mismatched key made `claimBindingForExecution` find no binding and fail.
5. **Tests.** Every non-refusal behaviour of the deleted `runtime.work-authorization.service.test.ts` has moved to `runtime.observer.service.test.ts`:
   - planning or session-scoped admission binding `(tenant, observer, project, native)` with no Execution lookup
   - externalSessionId, harnessKey and projectId mismatches with `param`
   - `machineId` and `harnessVersion` forwarded to both the binding and the claim

   The intended refusals (record-only, prohibited work, implement without a Run) are now positive tests. The error code changed from `authorization-context-unavailable` to `runtime-cross-session-denied`, and the same field is still named. No test was skipped or loosened.
6. **Code quality.** No dead code is left from the deletion: a grep for `authorizeTelemetryWork|bindAdmittedObserver|recordAuthorizedWork` finds nothing. There is no duplicate authorization helper, and the names are clear. Remaining points are Nits 1 and 2. A pre-existing lint warning (unused `credentialId`, `runtime.observer.service.ts:365`) is not from this diff.

## Changes (this review)

- `apps/api/src/modules/runtime/runtime.repository.ts`: `touchExecutionActivityIfStale` now also requires `status in ('queued', 'running')`, and its doc comment says why.
- `apps/api/src/modules/runtime/__tests__/runtime.repository.test.ts`:
  - New test: "never advances lastServerActivityAt on an ended execution".
  - The existing test's exact `where` expectation now includes the status filter. This makes it stricter, not looser.

## Verification

| Check | Command | Result |
| --- | --- | --- |
| Failing first | `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts --maxWorkers=1 src/modules/runtime/__tests__/runtime.repository.test.ts` (before the fix) | Exit 1, 1 failed and 1 passed: `lastServerActivityAt` became `1000n` on a `completed` execution (observed) |
| Same test after the fix | same command | 2/2 passed (observed) |
| Only Execution write in scope | `grep -rn "\.execution\.\(update\|upsert\|create\)\|updateExecution\|projects_executions" apps/api/src/modules/runtime/*.ts apps/api/src/modules/harness-sessions/*.ts` | One hit: `runtime.repository.ts:914` (observed) |
| Unit suites | `eight76 heavy --class test --key review-proj-181-units -- env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts --maxWorkers=1 src/modules/runtime src/modules/harness-sessions` | 15/15 files, 130/130 tests passed (observed) |
| Delivery DB (`127.0.0.1:55438/delivery_test`) | `eight76 heavy --class test --key review-proj-181-delivery-db -- env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID pnpm --filter @876/projects-api exec vitest run --config vitest.delivery-db.config.ts --maxWorkers=1` | 21/21 files, 183/183 tests passed in 175.9s (observed) |
| Lint | `pnpm --filter @876/projects-api exec eslint --config eslint.config.mjs` on the changed runtime and harness-sessions files | 0 errors, 1 pre-existing warning (observed) |
| Format | `pnpm exec prettier --write` on the two files changed here | Clean (observed) |
| API typecheck | not run | Out-of-memory on this host (see memory note and the earlier report) |

## Not done

- Nits 1–3 are left as they are; the orchestrator can decide whether to change them.
- The API typecheck was not run, because it runs out of memory on this host.
- No commits, Git state changes, MCP writes other than my own session and report, or edits outside the runtime and harness-sessions modules.
