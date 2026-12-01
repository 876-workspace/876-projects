# Report 06: shared execution board and heavy-operation leases

Brief: `plans/fleet-board/briefs/06-admission-board.md`. A first worker stopped partway when its quota ran out; this run reviewed all of its uncommitted work, found it complete against the Brief, and verified it. No code was changed in this run. Nothing was committed, pushed, deployed or applied to a shared database.

## What changed

- Execution request reuses `RunDispatchItem` and its attempts. Migration `apps/api/prisma/migrations/20261201030000_execution_requests/migration.sql` adds `machine_id`, `reason_code`, `reason_detail`, `memory_mb`, `expires_at` and one index; schema in `apps/api/prisma/schema/delivery.prisma:177-193`. Additive only.
- Server policy: `apps/api/src/modules/execution-requests/execution-request.policy.ts` (states `:7`, reason codes `:38`, exit classes `:54`, 2 h expiry `:67`, aging `:73`, `decideClaim` `:105`, `waitState` `:190`, `exitState` `:202`).
- Server service: `execution-request.service.ts` (`postExecutionRequest` `:120`, atomic per-machine `claimExecutionRequest` `:196`, `acknowledgeExecutionRequest` `:525`, `releaseExecutionRequest` `:564`, `finishExecutionRequest` `:597`, `cancelExecutionRequest` `:634`, `moveExecutionRequest` `:664`, `executionBoard` `:708`). Lapsed leases are reconciled against the machine's reported processes before reassignment.
- API: `delivery.execution-request-controller.ts`, `delivery.execution-request-service.ts`, routes in `delivery.routes.ts:50-85`, id prefix in `apps/api/src/platform/ids.ts`.
- SDK: `sdk/src/execution-requests.ts` (contracts), `sdk/src/resources/machines.ts`, `sdk/src/agent-daemon/protocol.ts`, exports in `sdk/src/index.ts`, `contracts.ts`.
- CLI daemon: `cli/src/daemon/admission-board.ts` (`ServerAdmission` `:42`, `roundOf` `:173`); `queue.ts` takes the server claim, then the existing slot and memory checks; `engine.ts` posts, waits in the daemon (`--max-wait`), acknowledges only once the process exists, classifies exits; `request-exit-class.ts` (OOM never maps to quota); `costs.ts` per-repository measured costs; `heavy.ts` leases for check, test, build, migrate, deploy with result reuse by commit, tree hash, command and environment; `fleet-command.ts:70` `eight76 fleet board`; `cli.ts`, `index.ts` wiring.
- Tests added: `execution-request.policy.test.ts`, `execution-request.integration.test.ts` (16), `delivery.machine.test.ts` additions, `sdk/src/execution-requests.test.ts`, `cli/src/daemon/{engine-board,fleet-board,queue-leases,request-exit-class}.test.ts`. They cover all four race cases: two orchestrators claiming the last slot, an orchestrator dying while holding a claim, a machine rebooting mid-run, ten concurrent heavy checks on one commit running one.
- `apps/api/vitest.delivery-db.config.ts` lists the new integration test. `apps/api/vitest.p3-scratch.config.ts` is the first worker's scratch config (loopback 55438 `fleet_p3_scratch` only); the orchestrator should delete it before committing.

## Checks (all with `--maxWorkers=1`, one at a time)

- `cd cli && npx vitest run src/daemon/{engine-board,fleet-board,queue-leases,request-exit-class}.test.ts`: 4 files, 23 tests passed.
- `cd apps/api && npx vitest run -c vitest.p3-scratch.config.ts` (scratch DB `fleet_p3_scratch` on 127.0.0.1:55438, migration already present): 16 passed.
- `cd apps/api && npx vitest run src/modules/execution-requests/execution-request.policy.test.ts src/modules/delivery/__tests__/delivery.machine.test.ts`: 28 passed.
- `cd sdk && npx vitest run src/execution-requests.test.ts`: 2 passed.
- `cd cli && NODE_OPTIONS=--max-old-space-size=2560 npx tsc --noEmit`: errors only in files this change does not touch (`delegations.test.ts`, `proc-scan.ts`, `root-sandbox.test.ts`, `hook-lineage.test.ts`, and `engine.ts:3348` `startupAttempts`, a line outside the diff).
- `cd sdk && ... npx tsc --noEmit`: errors only in `src/agent-lineage.test.ts`, untouched.
- `cd apps/api && ... npx tsc --noEmit` (3 GB heap): killed by OOM (exit 137); host had about 3.4 GB available, below the 4.5 GB the Brief requires. Not verified; run on a host with room.

## Not done / for the orchestrator

- API typecheck not completed (above). The pre-existing tsc errors in cli and sdk were not checked against `main`.
- The full delivery-db suite was not run, only the new and touched tests.
- Review the full diff before committing; delete `apps/api/vitest.p3-scratch.config.ts`.
