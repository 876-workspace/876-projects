# Cancel Rex workers

Issue: PROJ-1062. Base branch: `feat/delegation-parity-audit` (PR #489). Branch: `feat/rex-cancel`.

## Current code
- Server cancel reaches the daemon at `cli/src/daemon/index.ts` (`cancelExecution` command ~line 842, `cancel` RPC ~line 1080) as `running.cancel(...) || cancelT3Delegation(...)`.
- `Engine.cancel` (`cli/src/daemon/engine.ts` ~3203) looks up `byExecution(executionId)`. Rex blocks never get an engine entry, so it returns `false` and cancel does nothing.
- Rex blocks are tracked by `RexForwarder` (`cli/src/runtimes/rex-forwarder.ts`): `register(blockRef, executionId)` keeps `registrations` (blockRef → base execution id) and `tracked` entries. `terminal()` sends the runtime update, calls `onTerminal` (credential cleanup via `settleRexDelegation`) and closes the block with `RexClient.close`.
- `RexClient.close(blockRef)` (`cli/src/runtimes/rex-client.ts:220`) runs `rex block close`.

## Target
1. Add `RexForwarder.cancel(executionId: string, reason?: string): Promise<boolean>`. Find the tracked, non-terminal entry for the execution (match `baseExecutionId`). If none, return `false`. Otherwise record the intent on the entry (`cancelled`, reason), call `client.close(ref)`, then send the terminal update with `runtimeStatus: 'exited'`, `terminationReason: 'cancelled'` (plus the reason in `metadata.cancelReason` when given), mark it terminal, save, and run `onTerminal`. If the block's own exit event arrives later, `terminal()` must be a no-op (already guarded by `entry.terminal`). If `close` throws, log it, still send the terminal update, and return `true`.
2. In `index.ts`, both cancel paths become `running.cancel(...) || rexForwarder.cancel(...) || cancelT3Delegation(...)`. Use the forwarder instance the daemon already builds; if it is created conditionally (Rex not installed), treat absence as `false`.
3. Flip `cancel: true` for Rex in `sdk/src/runtime/delegation-capabilities.ts` and its test.

## Behaviour
| Case | Result |
| --- | --- |
| Running Rex block, cancel | block closed, Execution ends `cancelled`, credentials revoked, returns true |
| Unknown execution | false; T3 path still tried |
| Already terminal | false |
| `close` fails | logged, Execution still ended cancelled, true |
| Late exit event after cancel | ignored |

## Tests
Extend `cli/src/runtimes/rex-forwarder.test.ts` with each row above using the existing fake client and outbox. Add a daemon-level test if one exists for `cancelExecution` routing.

## Checks
`pnpm --filter ./cli exec vitest run src/runtimes src/daemon/index` (scoped), `pnpm --filter ./cli typecheck`, sdk `vitest run src/runtime`. Do not commit; write your report to `plans/rex-delegation-and-activity/reports/04-cancel-rex-workers.md`.
