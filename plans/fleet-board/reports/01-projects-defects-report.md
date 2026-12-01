# Execution defects in the fleet live view

## Summary

The `fix/live-view` worktree contains the fixes for B, D, F, G, and H and changes that reduce API memory use and session-end response size for E. The original hostbox heap exhaustion remains unattributed. The work continues from the 14 inherited changes. A and C remain assigned to the other orchestrator.

## Cause and fix

| Defect | Cause and implementation |
| --- | --- |
| B. Ownerless executions | The existing runtime lease query excluded local bindings, while the no-binding fallback waited an hour. CLI cancellation stopped at the local daemon response. The sweep now checks server activity and the runtime lease at the 15-minute cutoff, locks the candidate executions, and writes the `lost` reason without creating an Execution Report. Machine heartbeats and live session reads run the sweep. The CLI asks the server to cancel an unowned execution when the local daemon declines or cannot be reached. The server checks for a live owner and leaves the Run open. Evidence `apps/api/src/modules/agent-sessions/agent-session.repository.ts:454`, `apps/api/src/modules/delivery/delivery.execution-sweep.ts:71`, `apps/api/src/modules/delivery/delivery.execution-sweep.ts:128`, `apps/api/src/modules/delivery/delivery.machine-repository.ts:186`, `cli/src/daemon/commands.ts:692`, `apps/api/src/modules/agent-sessions/agent-session.service.ts:1823`. |
| D. Project selection without an Issue | A start with an existing hook binding reused that binding before it considered the requested Project. A fresh API start already resolved a Project first. An explicit Project now reaches the API even for an existing binding. Root starts without an Issue use the requested Project to create their Issue when new placement is needed. The service checks write access to the prior Project on cross-project moves. Evidence `mcp/src/agent-session-tools.ts:703`, `apps/api/src/modules/agent-sessions/agent-session.repository.ts:869`, `apps/api/src/modules/agent-sessions/agent-session.service.ts:1175`, `apps/api/src/modules/agent-sessions/agent-session.service.ts:1343`. |
| E. API memory and session-end reply size | Native-ref lookups and some single-session responses loaded the tenant tree. Listings loaded historical rows before filtering. The delegation and integration rate-limit maps retained keys after their windows expired. Native-ref lookup now queries the open execution directly, individual responses load the relevant Run, and session listings cap the execution query and restrict ended rows in the live view to 24 hours. Telemetry reads select the fields needed by the view. Rate-limit buckets expire and have a fixed capacity. MCP `session.end` returns the identifiers and outcome with bounded notice text. A test passes an 84 KB child history and verifies the MCP result stays below 3 KB. Evidence `apps/api/src/modules/agent-sessions/agent-session.repository.ts:169`, `apps/api/src/modules/agent-sessions/agent-session.service.ts:428`, `apps/api/src/modules/agent-sessions/agent-session.service.ts:499`, `apps/api/src/platform/rate-buckets.ts:1`, `mcp/src/agent-session-tools.ts:1156`. |
| F. Start on a named Issue | The MCP start handler updated identity and returned the hook-bound session before forwarding Issue, title, or tasks. The API only moved certain standing-Issue or misregistered child sessions, and the gateway reduced task states to titles. Explicit start now forwards the native ref and task states. The API updates the same eligible execution and routes Issue changes through the existing claim transaction. Brief-bound workers retain their placement. Evidence `mcp/src/agent-session-tools.ts:703`, `mcp/src/agent-session-tools.ts:844`, `mcp/src/gateway/session.ts:116`, `apps/api/src/modules/agent-sessions/agent-session.service.ts:1306`, `apps/api/src/modules/agent-sessions/agent-session.service.ts:1665`. |
| G. Shell subprocesses counted as workers | The inherited hook guard required launch intent for ancestry-derived native refs, but a bound ancestor could still resolve by Execution ID and bypass the guard. The hook's exported native parent ref could also be mistaken for an explicit launch. SDK lineage now treats matching inherited refs as ancestry and keeps the native ref so the hook can check its recorded intent. Explicit launches and managed executions retain their launch paths. The two inherited hook files were preserved as received. Evidence `sdk/src/agent-lineage.ts:297`, `cli/src/integration/hook-run.ts:1018`, `cli/src/integration/hook-run.ts:1052`. |
| H. Executions of closed Runs | Run finalization could leave open execution rows, and the session mapper derived liveness without reading Run status. The mapper now reports ended for a terminal Run, and both finalization and root-session close end its remaining open executions in the closing transaction. The reconciliation cycle also handles historical rows. Evidence `apps/api/src/modules/agent-sessions/agent-session.mapper.ts:666`, `apps/api/src/modules/delivery/delivery.finalization-repository.ts:584`, `apps/api/src/modules/agent-sessions/agent-session.service.ts:1951`, `apps/api/src/modules/delivery/delivery.execution-sweep.ts:97`. |

## Changed files

| Directory | Files |
| --- | --- |
| `apps/api/src/http` | `errors.ts` |
| `apps/api/src/modules/agent-sessions` | `agent-session.controller.ts`, `agent-session.mapper.ts`, `agent-session.mapper.test.ts`, `agent-session.repository.ts`, `agent-session.repository.test.ts`, `agent-session.schemas.ts`, `agent-session.service.ts`, `agent-session.service.test.ts` |
| `apps/api/src/modules/delivery` | `delivery.delegation-rate-limit.ts`, `delivery.execution-sweep.ts`, `delivery.execution-sweep.test.ts`, `delivery.finalization-repository.ts`, `delivery.lifecycle.ts`, `delivery.machine-repository.ts`, `__tests__/delivery.machine-repository.test.ts`, `__tests__/delivery.run-finalize.test.ts` |
| `apps/api/src/modules/integration` | `integration.guard.ts` |
| `apps/api/src/platform` | `rate-buckets.ts`, `rate-buckets.test.ts` |
| `cli/src/daemon` | `api.ts`, `commands.ts`, `commands.test.ts`, `__tests__/incident-replay.integration.test.ts` |
| `cli/src/integration` | Inherited `hook-run.ts` and `hook-lineage.test.ts` |
| `mcp/src` | `agent-session-tools.ts`, `agent-session-tools.test.ts`, `gateway/session.ts`, `gateway/session.test.ts` |
| `sdk/src` | `agent-lineage.ts` |
| `plans/fleet-board/reports` | `01-projects-defects-report.md` |

## Verification

| Check | Result |
| --- | --- |
| `eight76 heavy --class test -- pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts --maxWorkers=1 src/modules/agent-sessions src/modules/delivery/delivery.execution-sweep.test.ts` | Inherited baseline. 163 passed. Four route tests failed at Supertest startup with `listen EPERM` in the sandbox. |
| `eight76 heavy --class check -- pnpm --filter @876/projects-api typecheck` | Terminated with exit 137 before diagnostics. |
| `eight76 heavy --class test -- pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts --maxWorkers=1 src/modules/agent-sessions/agent-session.service.test.ts src/modules/agent-sessions/agent-session.repository.test.ts src/modules/agent-sessions/agent-session.mapper.test.ts src/modules/delivery/delivery.execution-sweep.test.ts src/modules/delivery/__tests__/delivery.run-finalize.test.ts src/platform/rate-buckets.test.ts` | Intermediate run. Updated the two stale mocks and assertions. One global setup hook timed out and one worker exited. |
| `eight76 heavy --class test -- pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts --maxWorkers=1 --pool=threads --hookTimeout=30000 --testTimeout=30000 src/modules/agent-sessions src/modules/delivery/delivery.execution-sweep.test.ts src/modules/delivery/__tests__/delivery.run-finalize.test.ts src/modules/delivery/__tests__/delivery.machine-repository.test.ts src/platform/rate-buckets.test.ts` | Passed 194 tests across 11 files, including all route tests with temporary local sockets. |
| `eight76 heavy --class test -- pnpm --filter @876/projects-mcp exec vitest run --maxWorkers=1 src/agent-session-tools.test.ts src/gateway/session.test.ts src/gateway/flow.test.ts` | 43 passed. Two existing session-end tests exceeded the five-second timeout. |
| `NODE_OPTIONS=--max-old-space-size=512 eight76 heavy --class test -- pnpm --filter @876/projects-mcp exec vitest run --maxWorkers=1 --pool=threads --testTimeout=30000 src/agent-session-tools.test.ts src/gateway/session.test.ts src/gateway/flow.test.ts` | A Vitest worker exited before reporting a test result. |
| `NODE_OPTIONS=--max-old-space-size=384 eight76 heavy --class test --max-wait 2m -- pnpm --filter @876/projects-mcp exec vitest run --maxWorkers=1 --pool=forks --testTimeout=30000 src/agent-session-tools.test.ts -t 'explicit placement\|compact result\|forwards acknowledgements\|Documentation requirement line'` | Passed all five selected MCP tests, including the two that timed out on the first run. |
| `eight76 heavy --class test -- pnpm --filter @876/agent-runtime exec vitest run --maxWorkers=1 --testTimeout=20000 src/daemon/commands.test.ts src/daemon/api.test.ts src/integration/hook-lineage.test.ts src/daemon/__tests__/incident-replay.integration.test.ts` | 19 passed. Three managed-delegation replay cases failed their launch-preflight assertions and three workers exited. The lineage replay case passed. |
| `eight76 heavy --class test -- pnpm --filter @876/agent-runtime exec vitest run --maxWorkers=1 --pool=threads --testTimeout=30000 src/daemon/commands.test.ts src/daemon/api.test.ts src/integration/hook-lineage.test.ts` | Vitest was terminated by `SIGKILL` before reporting a result. |
| `NODE_OPTIONS=--max-old-space-size=384 eight76 heavy --class test -- pnpm --filter @876/agent-runtime exec vitest run --maxWorkers=1 --pool=threads --testTimeout=30000 src/daemon/commands.test.ts src/integration/hook-lineage.test.ts -t 'execution no daemon owns\|does not register a process the harness tools started\|still adopts the execution of a launched worker'` | Passed all five selected cancellation and lineage regressions. |
| `git diff --check` | Passed. |

## Known limitations

- The 876 context read returned no active session and could not resolve the Project for path documentation. The brief forbids MCP writes, so this work did not start or rebind a tracking session. A read of the closed-Run example `agex_01a22cffe0ee70eba566fbfa9c2efc4e` returned zero visible records. That read does not verify the deployed live view.
- The memory test covers bucket retention across repeated requests, and the MCP test covers payload size. A hosted heap profile or soak is needed to determine whether the fixed retention and allocation paths explain the crashes.
- The 15-minute sweep preserves an execution with an open child on an open Run. The bounded background sweep processes up to 200 candidates per pass. Closing a specific Run has no batch limit.
- The unit suites exercise mocked persistence and runtime ownership. The 13 ownerless sessions, 12 closed-Run sessions, and two-orchestrator live count still require deployment verification.

## Follow-up actions

- Review and land the worktree changes. Rebuild and release the CLI and MCP bundles from the merged code and deploy the API once the delivery is ready.
- Verify that the existing machine heartbeat and session-read paths end the stale records and that both active orchestrators appear under their intended Issues with no phantom workers. Confirm the heap stays bounded under deployed traffic before changing the hostbox heap setting.

## Brief 01b

- The orphan sweep excludes execution IDs named by fresh same-tenant machine heartbeats before selecting its batch. It checks observations again after locking the candidates. The query selects only `observedProcesses`, and a heartbeat at the 15-minute cutoff is stale. Evidence `apps/api/src/modules/delivery/delivery.execution-sweep.ts:30`, `apps/api/src/modules/delivery/delivery.execution-sweep.ts:162`, `apps/api/src/modules/delivery/delivery.execution-sweep.ts:198`.
- Machine heartbeats store incoming observations before reconciliation so the sweep can use the current sample. Session reads also apply observed-process protection to the older silence and expired-lease rules. Evidence `apps/api/src/modules/delivery/delivery.machine-repository.ts:226`, `apps/api/src/modules/agent-sessions/agent-session.service.ts:2040`, `apps/api/src/modules/agent-sessions/agent-session.repository.ts:398`.
- `onlyUnowned` cancellation returns `agent-sessions/runtime-owned` when a fresh process observation names the execution. Evidence `apps/api/src/modules/agent-sessions/agent-session.service.ts:1843`.

### Verification

| Command | Result |
| --- | --- |
| `eight76 heavy --class test -- pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts --maxWorkers=1 --pool=threads src/modules/delivery/delivery.execution-sweep.test.ts src/modules/agent-sessions/agent-session.service.test.ts` | The first run exposed an incomplete machine fixture. After correcting that fixture, all 98 tests passed. |
| `eight76 heavy --class test -- pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts --maxWorkers=1 --pool=threads --hookTimeout=30000 --testTimeout=30000 src/modules/agent-sessions src/modules/delivery/delivery.execution-sweep.test.ts src/modules/delivery/__tests__/delivery.run-finalize.test.ts src/modules/delivery/__tests__/delivery.machine-repository.test.ts src/platform/rate-buckets.test.ts` | The sandbox run passed 194 tests and blocked four Supertest route cases with `listen EPERM`. The repeat with temporary local sockets passed all 199 tests across 11 files, including the added legacy reconciliation check. |
| `eight76 heavy --class check -- pnpm --filter @876/projects-api typecheck` | Node reached its heap limit and exited 134 before reporting diagnostics. |
| `NODE_OPTIONS=--max-old-space-size=2560 eight76 heavy --class check -- pnpm --filter @876/projects-api typecheck` | The job exceeded its memory limit and was killed with exit 137 before reporting diagnostics. |
| `eight76 heavy --class check -- pnpm --filter @876/projects-api exec eslint --config eslint.config.mjs src/modules/agent-sessions/agent-session.repository.ts src/modules/agent-sessions/agent-session.repository.test.ts src/modules/agent-sessions/agent-session.service.ts src/modules/agent-sessions/agent-session.service.test.ts src/modules/delivery/delivery.execution-sweep.ts src/modules/delivery/delivery.execution-sweep.test.ts src/modules/delivery/delivery.machine-repository.ts src/modules/delivery/__tests__/delivery.machine-repository.test.ts` | Passed with four existing unused-variable warnings in `agent-session.service.ts`. |
| `NODE_OPTIONS=--max-old-space-size=2048 eight76 heavy --class check -- pnpm --filter @876/projects-api exec tsc --noEmit -p /tmp/fleet-board-01b-tsconfig.56GhV4.json` | The narrower project included the four changed test entry points. Node reached its heap limit before reporting diagnostics. The temporary config was removed. |
| `git diff --check` and `git diff --no-index --check /dev/null <path>` for the untracked sweep files and report | No whitespace errors. |

### Known limitations

- 876 Projects returned no active session and could not resolve the project for path documentation. The brief forbids MCP writes.
- The tests verify API reconciliation and cancel behavior. The Agents page applies its own activity filters, and deployed visibility remains unverified.
