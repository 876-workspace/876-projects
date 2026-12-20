# Report fallback, live output and usage for Rex workers

## Summary

Implemented PROJ-1069. Rex workers now submit a worker file report when no non-recovery final or partial Execution Report exists, stream terminal output into the existing observer tap, and collect harness usage after terminal handling. The shared launch tap, report fallback, and usage-capture code is moved into daemon modules and used by both process and Rex paths.

## Changes

- Moved launch-tap setup and observer registration into `cli/src/daemon/launch-tap.ts`. The daemon engine, delegation launcher, and Rex forwarder use the shared implementation. Rex launch metadata is persisted with the forwarder registration so report, output, and usage handling survive reconciliation and daemon restart.
- Moved worker file-report fallback into `cli/src/daemon/report-fallback.ts`. Rex terminal handling reads `reportPath` from the launch metadata and submits the file report only when no non-recovery final or partial report exists.
- Moved usage collection into `cli/src/daemon/usage-capture.ts`. Both process workers and Rex workers use the same collection path, with Rex usage identity derived from the harness and session ref and guarded by per-Execution state so repeated terminal events do not capture usage twice.
- Added `RexClient.terminalOutput()` and connected the Rex forwarder to `TapRunner` via `TapRunner.feed()`. Terminal output is rate-limited and parsed through the same stream parsers and observer-enqueue path as process workers.
- Added Rex terminal output handling to `RexClient` using Rex's control and data WebSockets. It performs the control and data handshakes, handles masked and fragmented frames, strips terminal snapshot framing, and filters Rex control messages before feeding output to the tap.
- Added tests for missing and present report fallback, observer-tap delivery, repeated terminal-event usage idempotence, WebSocket terminal output, and Rex launch metadata gating.

## Changed files

- `cli/src/daemon/delegations.ts`
- `cli/src/daemon/delegations.test.ts`
- `cli/src/daemon/engine.ts`
- `cli/src/daemon/index.ts`
- `cli/src/daemon/launch-tap.ts`
- `cli/src/daemon/report-fallback.ts`
- `cli/src/daemon/taps/runner.ts`
- `cli/src/daemon/taps/runner.test.ts`
- `cli/src/daemon/usage-capture.ts`
- `cli/src/runtimes/rex-client.ts`
- `cli/src/runtimes/rex-client.test.ts`
- `cli/src/runtimes/rex-forwarder.ts`
- `cli/src/runtimes/rex-forwarder.test.ts`

## Verification

| Check | Result |
| --- | --- |
| `pnpm --filter ./cli exec vitest run src/daemon/delegations.test.ts src/daemon/taps/runner.test.ts src/runtimes/rex-client.test.ts src/runtimes/rex-forwarder.test.ts` | Passed: 4 files, 102 tests, duration 76.93s. |
| `pnpm --filter ./cli typecheck` | Passed with exit code 0. |
| `pnpm check:architecture` | Passed: API source, Prisma ownership, package delegation and deployment entrypoint boundaries passed. |
| `git diff --check` | Passed. |

## Deviations

The Brief specified feeding output from `RexClient.events` into the existing observer tap. `rex events --all --json` does not carry terminal output bytes, so live output is fed from Rex's control and data WebSocket protocol through `RexClient.terminalOutput()` instead. The output still uses the existing stream parsers, observer tap, and batching/rate-limit path.

The forwarder waits until launch metadata has been recorded before adopting a Rex block, and the delegation map is exposed as a live read-only view so the forwarder can apply that gate without changing startup order. Claude Rex worker identities use `claude-code:<session-id>` so they match the identity used by the process-worker usage path.

## Follow-up actions

No commits were created. The implementation and report are ready for review.
