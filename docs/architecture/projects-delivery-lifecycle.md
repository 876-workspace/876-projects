# Projects Delivery lifecycle

Delivery owns attempt finalization. Issues remain durable work; Runs are immutable attempts; Executions are runtime participation; Tasks are semantic work; verification is evidence; presence is observation.

## Finalization boundary

`runs_complete` keeps its external name. The API requires a truthful `result` and nonempty `completionSummary`; AI callers also supply their admitted root `finalizingExecutionId`. Optional `taskResolutions` and permitted `waivers` reconcile final evidence inside the same database transaction.

The coordinator lives in `delivery.finalization-service.ts`; database operations live in `delivery.finalization-repository.ts`. Lifecycle writes lock Issue, Run, then Executions, in that order. Task/check mutations share the Run lock. Finalization validates semantic requirements, reconciles Tasks, closes ordinary Steps, materializes a final root Report, terminalizes the attempt and active root, applies the existing Issue workflow engine, and persists the finalization audit snapshot and automation outbox before commit.

Run status and semantic result remain separate under the existing storage contract. A finalized Run has terminal status `completed`; its result is `completed`, `partial`, `blocked`, `failed`, `canceled`, or `interrupted`. Legacy failed/canceled status records remain terminal. Existing terminal Execution outcomes are preserved. Active roots map partial/blocked to completed, failed to failed, canceled to canceled, and interrupted to interrupted.

For a successful result, semantic Tasks must be completed or validly canceled, required verification and acceptance criteria must pass or be validly waived, children must be terminal, and explicit failed/blocked Steps must be resolved. The optional Tier-1 Docs policy remains a success gate. Ordinary open Steps and the root Report do not require separate cleanup calls. Non-success results retain unresolved-work snapshots. Git artifacts are not generic completion requirements.

Named native list identity, harness key, and external Task identity canonicalize duplicate representations after takeover. Empty/session-local list identities and matching titles do not establish equivalence. Resolutions update each persisted representation and remain attributed in the finalization record.

The immutable `delivery.finalized` event contains a snapshotVersion: 1 record decoded with the frozen RunFinalizationSnapshotV1 schema, independently of the current Run resource. It preserves the original response, actor, outcome, Task resolutions, human-attributed waivers, verification assessment and unresolved work. A same-finalizer/same-result retry returns that original snapshot, including after an Issue reopens. Conflicting retries cannot rewrite history. An old client completing the already-finalized root receives idempotent success. Terminal-bound MCP mutations receive `EXECUTION_TERMINAL`; startup and replay operations remain available.

## Issue workflow and follow-up

An implementing Run with an admitted running root starts the Issue through the existing workflow engine. Planning alone does not change the Issue. An Issue already in the target category retains its selected state. Otherwise Delivery uses the project's explicit startedStateId/completedStateId preference, then a sole candidate, then the lowest-position active state with an ID tie-breaker. Multiple candidates emit delivery.workflow_state_ambiguous; zero candidates return an actionable configuration error.

The default `closePolicy` is `on-run-complete`. `manual` leaves Issue completion to the operator. These are the only supported policies; GitHub merge automation is outside this release. A successful attempt closes an eligible Issue only when no competing nonterminal attempt owns work. Non-success outcomes leave the Issue active.

Workflow restrictions may leave a completed attempt with `issueLifecycle: blocked`. The finalization snapshot preserves that split. An authorized operator can retry only the Issue transition; its separate audit event does not rewrite the original completion snapshot. Follow-up implementation uses a new Run. Explicit `supersedesRunId` requests close an abandoned predecessor as interrupted and retain its successor in finalization metadata; a recent runtime/takeover prevents supersession.

## Runtime, recovery and presentation

Only a fresh observed lease counts as Live. Recent server writes and nonterminal database statuses do not substitute for a runtime. Waiting requires a declared wait. Late lease claims/renewals recheck terminal Run and Execution state and cannot resurrect Live.

Readiness (`not-ready`, `ready`, `blocked`, `terminal`) and runtime (`live`, `no-signal`, `stopped`, `none`) are independent. Home, Live and Delivery consume server projections. Stale unfinished attempts remain discoverable under Needs attention. Completed attempts with blocked Issue transitions also remain attention items until resolved or superseded. Recent terminal history has a five-hour visibility window; that window never resolves unfinished work.

The initial rollout has **no automatic successful finalization**. Ready attempts without a runtime surface operator finalization and machine-readable `runs_complete` guidance. Operators can reconcile final Tasks, finalize with gaps, request resume instructions, retry Issue completion, or close an attempt as interrupted. Every action is audited. Resume requests do not fabricate a runtime or reset recovery clocks; actual takeover admission does. Root takeover serializes under lifecycle locks and cannot silently replace a fresh owner.

The authenticated `/internal/delivery/reconcile` job supports DELIVERY_RECOVERY_MODE=off|dry-run|enforce, defaulting to off. Dry-run logs eligibility and proposed outcomes without mutation; enforce records interruption after 24 hours without trustworthy runtime/start evidence or a valid takeover. Lifecycle locks use FOR UPDATE SKIP LOCKED, and all evidence is rechecked under lock. The bundled Vercel cron uses a daily schedule compatible with Hobby scheduling; a faster cadence requires a verified plan or external scheduler. Declared waits and ready attempts are exempt from interruption. It never converts silence into success or failure. Keyset pagination advances past deferred attempts so they cannot starve abandoned work. Each interruption uses the same coordinator. Completed Harness Sessions are not required; one native session can span several Runs.

## Operational verification

`GET /v1/organizations/:organizationId/delivery/lifecycle-health` and the Delivery health panel expose missing-runtime, ready-to-finalize, terminal-root, unexpectedly-open-Issue, unresolved-Task/check, open-Step, and expired-attempt counts. The scheduled recovery job also emits invariant diagnostics. Finalization success, blockers, replay, interruption and Issue transition blocks produce focused lifecycle logs.

The real PostgreSQL finalization suite runs against the guarded loopback `delivery_test` database on port 55438. It covers atomic reconciliation, immutable retry after reopen, concurrent finalizers, worker races, rollback, non-success outcomes, workflow splits/retry, takeover fencing, explicit supersession and late heartbeats. Projection, MCP transport, BFF authority and guidance drift have focused tests.

Applying the migration and deploying the code are separate release operations. Production launch requires inspecting actual lifecycle diagnostics and resolving contradictions; passing local tests does not assert that production records, including TRI-1, have been repaired. Historical remediation must independently establish completion evidence or record an honest interruption.

## Success and event consumer contract

Run status describes finality; result is the authoritative semantic outcome. Use isTerminalRun() for lifecycle checks and isSuccessfulRun() for success. isFailedRun() and isInterruptedRun() classify outcomes. A local ESLint rule rejects direct Run completed-status predicates. The success audit covers Issue delivery projection, Live/Home aggregation, Run details, runtime timeline, diagnostics, historical reconciliation, automation and reports. Task, Step, Execution, Project and Milestone completed statuses retain their independent meanings. Historical reconciliation records partial results and never proves success. Reports analytics count Execution outcomes separately from Run success.

Verification gates successful results only when policy is required. Off/recommended checks retain failed/pending evidence as advisory in the V1 verification snapshot. Non-success results remain terminalizable regardless of check state. Waivers and interrupted outcomes require operator/system authority; ordinary agents report completed, partial, blocked, failed or canceled. Human waivers record actor, reason, timestamp, Run and Issue.

Finalization events and outbox rows commit atomically with state, but delivery order between Run, Execution, Issue and delivery.finalized is not guaranteed. Consumers must tolerate reordering, duplication, retries and delays. Every event has a stable event ID; side effects must use an idempotency key scoped to consumer plus event ID. Consumers query canonical durable state rather than treating the last received event as lifecycle truth. Existing automation records are unique by ruleId/eventId; succeeded deliveries are skipped on retry. Cross-event side effects representing the same finalization must additionally key on the Run's immutable finalization ID.

Original finalization remains immutable when Issue completion is later resolved. API responses expose issueLifecycleResolution separately, including resolution time and operator identity. Stored replay always returns the original snapshot.

## Rollout and follow-up

Deploy with recovery off, inspect diagnostics, then run several dry-run cycles before enabling enforce. Successful automated reconciliation remains disabled. Production migration, scheduler plan verification, real browser acceptance and actual executed CI are release gates. Dedicated delivery.finalize permissions, stronger Needs Attention presentation and optimized development_resume behavior remain follow-up work.
