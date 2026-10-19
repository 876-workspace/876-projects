# Projects Delivery lifecycle

Delivery owns attempt finalization. Issues remain durable work; Runs are immutable attempts; Executions are runtime participation; Tasks are semantic work; verification is evidence; presence is observation.

## Finalization boundary

`runs_complete` keeps its external name. The API requires a truthful `result` and nonempty `completionSummary`; AI callers also supply their admitted root `finalizingExecutionId`. Optional `taskResolutions` and permitted `waivers` reconcile final evidence inside the same database transaction.

The coordinator lives in `delivery.finalization-service.ts`; database operations live in `delivery.finalization-repository.ts`. Lifecycle writes lock Issue, Run, then Executions, in that order. Task/check mutations share the Run lock. Finalization validates semantic requirements, reconciles Tasks, closes ordinary Steps, materializes a final root Report, terminalizes the attempt and active root, applies the existing Issue workflow engine, and persists the finalization audit snapshot and automation outbox before commit.

Run status and semantic result remain separate under the existing storage contract. A finalized Run has terminal status `completed`; its result is `completed`, `partial`, `blocked`, `failed`, `canceled`, or `interrupted`. Legacy failed/canceled status records remain terminal. Existing terminal Execution outcomes are preserved. Active roots map partial/blocked to completed, failed to failed, canceled to canceled, and interrupted to interrupted.

For a successful result, semantic Tasks must be completed or validly canceled, verification and acceptance criteria must pass or be validly waived, children must be terminal, and explicit failed/blocked Steps must be resolved. The optional Tier-1 Docs policy remains a success gate. Ordinary open Steps and the root Report do not require separate cleanup calls. Non-success results retain unresolved-work snapshots. Git artifacts are not generic completion requirements.

Named native list identity, harness key, and external Task identity canonicalize duplicate representations after takeover. Empty/session-local list identities and matching titles do not establish equivalence. Resolutions update each persisted representation and remain attributed in the finalization record.

The immutable `delivery.finalized` event contains the original response snapshot, actor, outcome, reconciled Task resolutions, waivers, and unresolved work. A same-finalizer/same-result retry returns that original snapshot, including after an Issue reopens. Conflicting retries cannot rewrite history. An old client completing the already-finalized root receives idempotent success. Terminal-bound MCP mutations receive `EXECUTION_TERMINAL`; startup and replay operations remain available.

## Issue workflow and follow-up

An implementing Run with an admitted running root starts the Issue through the existing workflow engine. Planning alone does not change the Issue. Workflow states are resolved by category, using the category's configured default or sole candidate; ambiguous configuration is an error.

The default `closePolicy` is `on-run-complete`. `manual` and `on-pr-merge` are reserved policies that leave Issue completion to their configured workflow; this implementation does not add GitHub merge automation. A successful attempt closes an eligible Issue only when no competing nonterminal attempt owns work. Non-success outcomes leave the Issue active.

Workflow restrictions may leave a completed attempt with `issueLifecycle: blocked`. The finalization snapshot preserves that split. An authorized operator can retry only the Issue transition; its separate audit event does not rewrite the original completion snapshot. Follow-up implementation uses a new Run. Explicit `supersedesRunId` requests close an abandoned predecessor as interrupted and retain its successor in finalization metadata; a recent runtime/takeover prevents supersession.

## Runtime, recovery and presentation

Only a fresh observed lease counts as Live. Recent server writes and nonterminal database statuses do not substitute for a runtime. Waiting requires a declared wait. Late lease claims/renewals recheck terminal Run and Execution state and cannot resurrect Live.

Readiness (`not-ready`, `ready`, `blocked`, `terminal`) and runtime (`live`, `no-signal`, `stopped`, `none`) are independent. Home, Live and Delivery consume server projections. Stale unfinished attempts remain discoverable under Needs attention. Completed attempts with blocked Issue transitions also remain attention items until resolved or superseded. Recent terminal history has a five-hour visibility window; that window never resolves unfinished work.

The initial rollout has **no automatic successful finalization**. Ready attempts without a runtime surface operator finalization and machine-readable `runs_complete` guidance. Operators can reconcile final Tasks, finalize with gaps, request resume instructions, retry Issue completion, or close an attempt as interrupted. Every action is audited. Resume requests do not fabricate a runtime or reset recovery clocks; actual takeover admission does. Root takeover serializes under lifecycle locks and cannot silently replace a fresh owner.

The authenticated hourly `/internal/delivery/reconcile` job records interruption after 24 hours without trustworthy runtime/start evidence or a valid takeover. Declared waits and ready attempts are exempt from interruption. It never converts silence into success or failure. Keyset pagination advances past deferred attempts so they cannot starve abandoned work. Each interruption uses the same coordinator. Completed Harness Sessions are not required; one native session can span several Runs.

## Operational verification

`GET /v1/organizations/:organizationId/delivery/lifecycle-health` and the Delivery health panel expose missing-runtime, ready-to-finalize, terminal-root, unexpectedly-open-Issue, unresolved-Task/check, open-Step, and expired-attempt counts. The scheduled recovery job also emits invariant diagnostics. Finalization success, blockers, replay, interruption and Issue transition blocks produce focused lifecycle logs.

The real PostgreSQL finalization suite runs against the guarded loopback `delivery_test` database on port 55438. It covers atomic reconciliation, immutable retry after reopen, concurrent finalizers, worker races, rollback, non-success outcomes, workflow splits/retry, takeover fencing, explicit supersession and late heartbeats. Projection, MCP transport, BFF authority and guidance drift have focused tests.

Applying the migration and deploying the code are separate release operations. Production launch requires inspecting actual lifecycle diagnostics and resolving contradictions; passing local tests does not assert that production records, including TRI-1, have been repaired. Historical remediation must independently establish completion evidence or record an honest interruption.
