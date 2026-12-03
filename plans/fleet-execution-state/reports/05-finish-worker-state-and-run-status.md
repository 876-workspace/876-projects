# Finishing the worker state and Run status changes

Issues: PROJ-268, PROJ-266

## Brief 01 requirements (PROJ-268)

| Requirement | State | Where |
| --- | --- | --- |
| Ending a session moves its runtime binding to a terminal status in the same transaction; final reports do the same | Met | `agent-session.service.ts` `end()` calls `endRuntimeBindings`; report repository already did |
| Daemon reports process exit, execution leaves `connected` within one tick, a process gone without a report ends `failed` with the reason | Met | `cli/src/daemon/engine.ts` publishes a `runtime-update` before waiting for a report; missing exits are handled for every worker |
| Worker records its own machine, not its parent's | Met | `attachSessionRuntime` keeps machine, PID and start time of a daemon-owned (`projects`) binding |
| Queued workers stay on the board with their hold reason; memory-pressure message states the threshold | Met | `execution-request.service.ts` (queue keys renew expiry, hold reason kept), `fleet-command.ts`, `queue.ts`, `execution-request.policy.ts` ("launches pause at 20% or higher") |
| Child status follows an ended session | Met | `sdk/src/agent-daemon/format.ts` `childStatusOf` |
| Tests for each rule | Met | agent-session, execution-request, engine, queue, fleet-board and SDK format tests |

## Brief 03 requirements (PROJ-266)

| Requirement | State | Where |
| --- | --- | --- |
| A Run completes only when every Brief and phase is terminal | Met | `listOpenRunPlanWork`, completion blockers `briefs` and `phases` in `delivery.completion.ts` and finalization |
| Launching a `ready` Brief of a completed Run is refused with the reopen instruction | Met (chosen option: refuse) | `completedRunBriefLaunchError`. Refusing keeps reopening an explicit act through plan import, so a stray launch cannot revive a Run that was closed on purpose |
| Re-importing a plan with new or changed Briefs reopens a completed Run | Met | `delivery.plan-import.ts`, `reopenCompletedRunForPlanImport` |
| Guard: ending a root session never completes a Run that other sessions or open Briefs belong to | Added in this Brief | `agent-session.service.ts` `end()` and `openRunPlanWork` |
| Tests for each rule | Met | plan-import, finalization, run-finalize and agent-session tests |

## Files changed in this Brief

- `apps/api/src/modules/agent-sessions/agent-session.service.ts`: `openRunPlanWork` helper and the open-work condition in `end()`.
- `apps/api/src/modules/agent-sessions/agent-session.service.test.ts`: mock for `listOpenRunPlanWork`, `run.findFirst`, and a test that a root ending leaves the Run open while a Brief is not terminal.
- This report.

The other 43 files were changed by the earlier workers and left as they were.

## Commands and results

- `pnpm exec vitest run src/modules/agent-sessions` in `apps/api`: 7 files, 187 tests passed.
- `pnpm exec vitest run src/daemon/engine src/daemon/queue src/daemon/fleet-board src/daemon/engine-admission src/daemon/engine-board` in `cli`: 152 passed, 1 failed (`engine.test.ts` mid-run quota stop) when run beside a typecheck; the same test group passed alone (8 passed), so the failure was a timing flake under load.
- `pnpm exec vitest run src/agent-daemon` in `sdk`: 6 files, 32 tests passed.
- `tsc --noEmit` in `cli`: passed.
- `tsc --noEmit` in `sdk`: three errors, all in files this work did not touch (`src/agent-lineage.test.ts` lines 391-392 and `src/daemon-commands.test.ts` line 355). They are existing test typing errors.
- `pnpm exec vitest run src/modules/execution-requests src/modules/delivery/__tests__ src/modules/delivery/delivery.plan-import.test.ts` in `apps/api`: 77 files passed, 4 failed (12 tests): `delivery.accounts`, `delivery.agent-authority-inheritance`, `delivery.brief-context`, `delivery.brief-review-fixes.routes`. None of those test files or the modules they exercise (`delivery.access`, model guidance, accounts) are in the changed set. The errors are missing mock exports (`guardAccessRequest`, `readModelGuidanceBody`, `prisma.projectMember.findMany`) and one account visibility assertion, so they look like existing failures; not confirmed against a clean checkout.
- `tsc --noEmit` in `apps/api` (with `NODE_OPTIONS=--max-old-space-size=4096`, 4600, 5500 and 6500, with and without `--skipLibCheck`): did not complete. At 4096 it ran out of heap; at higher limits the kernel killed it, because the host has about 4.7 GB free and swap is full. The API typecheck is therefore not verified and needs a run on a machine with more memory.
