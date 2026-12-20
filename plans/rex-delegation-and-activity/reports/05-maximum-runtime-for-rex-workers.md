# Maximum runtime for Rex workers

## Summary

Implemented PROJ-1063. Rex workers now have an optional maximum runtime enforced by the daemon forwarder. The original deadline survives daemon restarts and subsequent attempts of the same Execution.

## Changes

- The delegation launcher passes an absolute deadline derived from the effective `maxRuntimeMs` to the Rex forwarder. The forwarder persists the deadline and includes its ISO timestamp in started runtime metadata.
- Reconciliation observes normal exits before stopping overdue active blocks. Explicit cancellation and runtime expiry share the block-close, terminal-update and credential-cleanup path. Runtime expiry uses `terminationReason: 'max-runtime'`.
- The first deadline is retained by base Execution ID even after an earlier block disappears. An adopted replacement attempt inherits it.
- The API ends an open Execution as failed when it accepts the Rex maximum-runtime exit, releases its Issue claims and revokes its delegation tokens. This also covers a daemon restart where the active launch credentials are no longer in memory.
- The SDK advertises maximum runtime support for Rex. Both process and Rex advertise the 86,400,000 ms maximum accepted by the shared delegation command schema.

## Changed files

- `cli/src/runtimes/rex-forwarder.ts`
- `cli/src/runtimes/rex-forwarder.test.ts`
- `cli/src/daemon/delegations.ts`
- `cli/src/daemon/delegations.test.ts`
- `cli/src/daemon/index.ts`
- `sdk/src/runtime/delegation-capabilities.ts`
- `sdk/src/runtime/delegation-capabilities.test.ts`
- `apps/api/src/modules/delivery/delivery.repository.ts`
- `apps/api/src/modules/delivery/__tests__/delivery.runtime-repository.test.ts`

## Verification

| Check | Result |
| --- | --- |
| `pnpm --filter @876/agent-runtime exec vitest run src/runtimes src/daemon/delegations` | Passed, 99 tests across 4 files. |
| `pnpm --filter @876/agent-runtime typecheck` | Passed. |
| `pnpm --filter @876/projects exec vitest run src/runtime` | Passed, 155 tests across 17 files. |
| `pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts src/modules/delivery/__tests__/delivery.runtime-repository.test.ts src/modules/delivery/__tests__/delivery.ended-runtime.test.ts` | Passed, 32 tests across 2 files. Generated the missing local Prisma client before retrying. |
| `git diff --check` | Passed. |

Forwarder tests use a controlled clock to cover no limit, the deadline boundary, normal exit, daemon restart, a replacement attempt after block removal, and an event arriving before launch registration. Delegation tests cover forwarding both an absent and a configured runtime limit. The API test covers the failed Execution verdict, claim release and token revocation.

## Deviations

The API change is required for the specified outcome. Previously an ordinary `exited` runtime update did not end an open Execution. The new end handling is restricted to Rex expiry updates with the explicit maximum-runtime reason.

## Known limitations

Expiry is enforced on the existing reconciliation interval (60 seconds by default) while Rex is reachable. The tests use fake Rex clients and mocked API persistence. No live Rex worker was stopped during verification.

## Follow-up actions

The implementation and report are ready for review. No commits were created.
