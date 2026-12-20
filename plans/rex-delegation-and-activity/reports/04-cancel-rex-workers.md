# Cancel Rex workers

## Summary

Implemented PROJ-1062 on `feat/rex-cancel`. Both daemon cancellation routes now close the tracked Rex block, queue cancellation evidence, persist terminal state and invoke credential cleanup. The SDK reports cancellation as supported for Rex.

## Changes

- `RexForwarder.cancel` matches a non-terminal block by its base Execution ID and records the cancellation intent. It serializes cancellation with the forwarder's event processing, attempts to close the block, and queues `runtimeStatus: 'exited'` with `terminationReason: 'cancelled'` and `metadata.cancelReason` when supplied.
- A close failure is logged and the terminal update and credential cleanup still run. Unknown or terminal Executions return `false`. Late exits and duplicate cancellation requests do not emit a second terminal update.
- The daemon tries the Engine, Rex forwarder and T3 in that order for both RPC and server-command cancellation.
- The API recognizes the Rex cancellation payload and ends an open Execution as canceled. It also records the runtime exit after server-issued cancellation, preserving the existing Execution verdict.
- The SDK capability and regression tests cover supported Rex versions, all Brief behavior cases, persisted terminal state, and both daemon routes.

## Changed files

- `cli/src/runtimes/rex-forwarder.ts`
- `cli/src/runtimes/rex-forwarder.test.ts`
- `cli/src/daemon/index.ts`
- `cli/src/daemon/daemon.integration.test.ts`
- `sdk/src/runtime/delegation-capabilities.ts`
- `sdk/src/runtime/delegation-capabilities.test.ts`
- `apps/api/src/modules/delivery/delivery.repository.ts`
- `apps/api/src/modules/delivery/__tests__/delivery.runtime-repository.test.ts`

## Verification

| Check | Result |
| --- | --- |
| `pnpm --filter ./cli exec vitest run src/runtimes src/daemon/index` | Passed, 39 tests across 3 files. |
| `pnpm --filter ./cli typecheck` | Passed. |
| `pnpm --filter ./sdk exec vitest run src/runtime` | Passed, 155 tests across 17 files. |
| `pnpm --filter ./cli exec vitest run src/daemon/daemon.integration.test.ts -t 'cancellation of a tracked Rex worker'` | Passed, 2 tests (17 skipped by filter). |
| `pnpm --filter ./apps/api exec vitest run --config vitest.config.ts src/modules/delivery/__tests__/delivery.runtime-repository.test.ts src/modules/delivery/__tests__/delivery.ended-runtime.test.ts` | Passed, 31 tests across 2 files. Generated the missing local Prisma client before retrying. |
| `pnpm --filter ./apps/api typecheck` | Failed. The default Node heap was exhausted. Retried with `NODE_OPTIONS=--max-old-space-size=8192`, which completed with numerous TypeScript diagnostics, including missing Cloudflare modules and unrelated contract mismatches in agent sessions, decisions and reviews. Full API typecheck remains unverified. |
| TypeScript semantic diagnostics for the two changed API files | Two errors, both in existing `deliveryEventData` insert calls at `delivery.repository.ts:5390` and `:5506`. Confirmed both statements are unchanged from HEAD. No diagnostics in the cancellation changes or the changed test file. |
| `pnpm check:architecture` | Passed. |
| `pnpm --filter ./cli exec vitest run src/daemon/command-channel.test.ts src/daemon/runtimes/t3.test.ts` | 22 passed, 1 failed. The T3 launch test `never starts a local process` returns `access-unverified` because its fake API lacks a required `list` method. The unchanged access-verification path prevents the launch. All command-channel tests passed. |
| `git diff --check` | Passed. |

## Deviations

The API repository change was necessary to satisfy the Brief's cancellation outcome with its specified runtime payload. Previously an `exited` runtime update did not end a running Execution, and an already canceled Execution rejected an exit update without an exit code. The new handling is limited to Rex updates carrying the explicit cancellation reason.

## Known limitations

Verification uses fake Rex clients and a fake daemon API. No live Rex process was canceled during testing. The supplemental T3 launch failure and full API typecheck diagnostics remain outside this Brief's cancellation work.

No commits were created.
