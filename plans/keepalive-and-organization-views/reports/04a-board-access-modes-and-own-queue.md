# Board access modes and viewer queue report

Brief: `plans/keepalive-and-organization-views/briefs/04a-board-access-modes-and-own-queue.md` (`impbrf_01a23e0a58b372a6b540e2238e3d0bbc`)  
Issue: PROJ-296  
Branch: `feat/delegation-service-defaults` in `/root/wt/delegation-service`

## What changed

- `apps/api/src/modules/delivery/delivery.fleet-access.ts`
  - Added `FleetAccessMode = 'fleet' | 'board'` and optional `organizationId?: string | null` on `FleetViewer` and `FleetAccessRecord`.
  - Updated `canSee(viewer, record, mode = 'fleet')`:
    - Denies cross-organization records whenever both `viewer.organizationId` and `record.organizationId` are present and differ.
    - Keeps `'fleet'` mode identical to the previous rule (own private records, organization-shared records, unowned organization records, and service credentials).
    - In `'board'` mode, allows any item belonging to the viewer's organization, including another member's private machines.
  - Added `redactPrivateMachine(machine)` returning `{ machineId, label: 'Private machine', private: true, runningCount }` with no processes, requests, accounts, or machine label leaked.
  - Updated `hiddenAccountRefs` to pass `'fleet'` explicitly to `canSee`.
- Explicit `'fleet'` mode at `canSee(` callers:
  - `apps/api/src/modules/delivery/delivery.usage.ts` (line 755)
  - `apps/api/src/modules/delivery/delivery.accounts-service.ts` (lines 121, 140)
  - `apps/api/src/modules/execution-requests/execution-request.service.ts` (line 1141, inside `executionBoard` without changing board logic or JSON schema)
  - Left `apps/api/src/modules/delivery/delivery.machine-service.ts` lines 418 and 425 untouched per the Do Not Edit rule (`apps/api/src/modules/delivery/delivery.machine-*`); they rely on the `'fleet'` default until updated in a follow-up.
- Personal queue endpoint:
  - `apps/api/src/modules/execution-requests/execution-request.service.ts`: added `listExecutionRequests(tenantId, viewer, now)` returning only open requests whose owning Run (`run.createdByUserId`) matches `viewer.userId` (or all open requests for a service viewer `{ userId: null }`).
  - `apps/api/src/modules/delivery/delivery.execution-request-service.ts`: added `listQueue(organizationId, viewer)`.
  - `apps/api/src/modules/delivery/delivery.execution-request-controller.ts`: added `queue` handler and forwarded `organizationId` in viewer context.
  - `apps/api/src/modules/delivery/delivery.routes.ts`: registered `GET /delivery/execution-requests/queue`.
  - Checked CLI (`cli/src/daemon/*command*.ts` and `cli/src/cli.ts`): there is currently no `eight76 queue` command (only `eight76 heavy queue` in `cli/src/heavy.ts` for the local daemon heavy-job queue). No CLI files were edited.
- Fleet status verification:
  - Confirmed `GET /delivery/fleet` (`delivery.machine-controller.ts` -> `delivery.machine-service.ts:fleetStatus`, untouched per Do Not Edit) passes `{ userId: getActorUserId(req, res) }` and filters machines, accounts, and limit snapshots in `'fleet'` mode via `canSee` (default `'fleet'`) and `hiddenAccountRefs`.
  - Confirmed the Fleet page (`src/app/(app)/fleet/page.tsx`, `src/app/api/delivery/fleet/route.ts`) calls `projects.delivery.fleet.retrieve` with `createActorAttestedFetch` (forwarding `x-actor-session-token`) and `eight76 fleet status` (`cli/src/daemon/fleet-command.ts`) calls the same `GET /delivery/fleet` endpoint.
- Unit tests:
  - `apps/api/src/modules/delivery/delivery.fleet-access.test.ts`: added coverage for `canSee` in `'fleet'` and `'board'` modes (own item, another member's shared item, another member's private machine, unowned item, another organization's item) and `redactPrivateMachine`.
  - `apps/api/src/modules/execution-requests/execution-request.service.test.ts`: added `listExecutionRequests` test with two owners (`usr_alice`, `usr_bob`), an unowned request, and a service viewer.
  - `apps/api/src/modules/delivery/delivery.fleet-status-access.test.ts`: added tests for `fleetStatus` and `GET /delivery/fleet` with two owners (`usr_alice`, `usr_bob`) plus `GET /delivery/execution-requests/queue` viewer forwarding.

## Verification

| Check | Command | Result | Notes |
| --- | --- | --- | --- |
| Delivery & queue unit tests | `pnpm --dir apps/api exec vitest run --config vitest.config.ts src/modules/delivery/delivery.fleet-access.test.ts src/modules/delivery/delivery.fleet-status-access.test.ts src/modules/execution-requests/execution-request.service.test.ts src/modules/delivery/__tests__/delivery.machine.test.ts src/modules/delivery/delivery.usage.test.ts` | Passed (5 files, 77 tests) | Observed |
| Accounts unit test (pre-existing diff check) | `pnpm --dir apps/api exec vitest run --config vitest.config.ts src/modules/delivery/__tests__/delivery.accounts.test.ts` | Failed (1 of 7: line 473 expected `private`, received `organization`) | Observed; unrelated to our edit (only `canSee` in `listAccounts`/`retrieveAccount` was touched; `upsertAccount` default changed in parallel commit `17da44720`) |
| ESLint on changed files | `pnpm --dir apps/api exec eslint --config eslint.config.mjs src/modules/delivery/delivery.fleet-access.ts src/modules/delivery/delivery.fleet-access.test.ts src/modules/delivery/delivery.fleet-status-access.test.ts src/modules/delivery/delivery.usage.ts src/modules/delivery/delivery.accounts-service.ts src/modules/delivery/delivery.execution-request-service.ts src/modules/delivery/delivery.execution-request-controller.ts src/modules/delivery/delivery.routes.ts src/modules/execution-requests/execution-request.service.ts src/modules/execution-requests/execution-request.service.test.ts` | Passed (exit 0) | Observed |
| API typecheck | `pnpm --dir apps/api typecheck` | Failed (OOM: exit 134 at default 2 GB heap; exit 137 / SIGKILL at 3.5 GB and 2.5 GB heap with swap exhausted on shared host) | Observed host memory constraint; typecheck not completed |

## What is left

- Run `pnpm --dir apps/api typecheck` on a host with sufficient free memory (>4 GB available RAM) to confirm full API typecheck passes.
- Add explicit `'fleet'` third argument to the two `canSee(viewer, ...)` calls in `apps/api/src/modules/delivery/delivery.machine-service.ts` (lines 418 and 425) once the parallel worker finishes editing `delivery.machine-*`.
- When `eight76 queue` CLI and SDK client method are added (and `/fleet/queue` web page is switched off `executionBoard`), point them at `GET /delivery/execution-requests/queue`.
- Follow-up Brief will switch the board builder (`executionBoard`) from `'fleet'` to `'board'` mode and apply `redactPrivateMachine` to other members' private machines.
