# Phase 05d report — Daemon delegation start, route suspension, fallback

Status: complete
Worker: antigravity / Claude Sonnet 5.5 / medium (continuation of a stopped worker)
Started: 2026-11-09T00:10Z Ended: 2026-11-09T00:17Z

## Summary

`startDelegation` (in `cli/src/daemon/delegations.ts`) now starts a queued delegation Execution. It resolves the profile and runs preflight; a preflight failure is recorded as runtime-update `startup_failed`. It issues the delegation token and renews it, wires OTLP telemetry (warnings only), builds the command with `buildDelegatedHarnessCommand` and the verbatim worker preamble, and launches through the engine's `launch`. When a managed process exits with usage-limit or auth, `handleDelegationExit` posts route health `suspended` with the parsed reset. If the delegation had no explicit target, it creates one fallback attempt on the same Brief with `client.delivery.delegations.create` and starts it. The daemon exposes this as RPC `delegation.start` and runs the exit handler through a new engine hook `onManagedExit`.

The previous worker's partial code was rewritten. It called SDK paths that do not exist (`executions.runtimeUpdate`, `executions.tokens.issue`), used `any` clients, optional-call guards and a duplicate token-refresh loop.

## Changes

| Path | Change |
| ---- | ------ |
| `cli/src/daemon/delegations.ts` | `startDelegation`, `handleDelegationExit`, `buildWorkerPreamble`, `resolveDelegationApi`, `DelegationApi`/`DelegationContext` types. |
| `cli/src/daemon/delegations.test.ts` | Preamble tests (verbatim §2) and daemon-level tests with a fake codex script and a recording API double: quota → route suspended → exactly one fallback; explicit target → no fallback; non-route failure → none; invalid model → `startup_failed`, no process. |
| `cli/src/daemon/index.ts` | `delegation.start` handler; `onManagedExit` wiring; `RunDaemonOptions.delegationApi` and `probes` (test injection). |
| `cli/src/daemon/engine.ts` | `onManagedExit` option, called after a managed entry is finalized (kept from the previous worker; the `Entry` re-export was removed). |
| `cli/src/daemon/api.ts` | `resolveDaemonCredentials` extracted; `resolveDaemonApi` uses it (shared with `resolveDelegationApi`). |
| `cli/src/daemon/server.ts` | Removed the previous worker's `any` index signature on `DaemonHandlers`. |

## Contracts added or changed

- Daemon RPC `delegation.start` takes `{ executionId, cwd?, install? }` and returns `DelegationStartResult`: `{ ok: true, executionId, profile, state, warnings }` or `{ ok: false, executionId, profile?, code?, error, details? }`. `code` is a daemon-internal preflight/resolution code (e.g. `invalid-model`, `no-healthy-route`); the MCP/CLI boundary maps it to `projects/…`.
- The fallback attempt carries `continuationNote = "fallback after <quota|auth> on <profile>"`. The note prefix is what prevents a second fallback; it survives daemon restarts.
- Route health upsert on exit: `{ harnessKey, account, model, status: 'suspended', reason: quota|auth, resetAt: parseQuotaReset(...) | null, detail (sanitized), observedByExecutionId }`.

## Decisions taken during implementation

- Reused `startDelegationRefresh` from `cli/src/launch.ts` through `createLaunchProjectsClient` (token issue/refresh/revoke, observer register/mint). Credentials are revoked when the process exits.
- Telemetry mirrors `launch.ts`: it needs a native session id (`--session-id` in the command), otherwise it adds a warning and runs without OTLP.
- An unparsed quota reset posts `resetAt: null` (suspended until observed healthy, per 05b). No invented default.
- Fallback eligibility is kept per Execution in daemon memory (explicit target, profile, cwd). After a daemon restart the route is not suspended and no fallback is made for a process that was running at the time.
- `profile.args` are inserted before the prompt argument.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `vitest run src/daemon/delegations.test.ts src/daemon/profiles.test.ts` | 19 passed | Observed |
| `vitest run src/daemon` | 13 files, 86 tests passed | Observed (before the final type-only edits; the final targeted rerun is listed below) |
| CLI `tsc --noEmit` (`NODE_OPTIONS=--max-old-space-size=2400`) | no errors | Observed |
| `vitest run src/daemon/daemon.integration.test.ts` | 12 passed on 2 reruns; 1 earlier run (twice in a row with other files) failed `cancels a managed worker` with `ENOTEMPTY` in the test's `afterEach` `rm` | Observed; looks like a cleanup race, not reproduced on rerun |
| `eslint` on changed daemon files | clean | Observed |
| SDK/API/web typecheck | — | Not run (host limits); the SDK change is a type-only addition in `protocol.ts`. |

## Out-of-scope edits

- `sdk/src/agent-daemon/protocol.ts` — added `'delegation.start'` to `DaemonMethods` and the `DelegationStartResult` type, so the RPC is typed instead of an `any` handler.
- `cli/src/daemon/profiles.ts` and `profiles.test.ts` (05c) — `resolveProfileWithSdk` read `routeHealth.list().data` as an array. The real SDK returns a list object, so the array is at `.data.data`. Fixed the type, the read and the test mock.

## Not done / remaining work

- 05e: MCP `delegate`/status/wait/cancel tools, CLI `delegate`, ensure-daemon, and mapping daemon codes to `projects/…` errors. They should call `delegation.start`.
- No test for `--install` (`runWorkspaceInstall`) through `startDelegation`, and none for token-refresh renewal while the process lives. Refresh is covered by the existing `delegation-refresh.test.ts`.

## Notes for later phases

- The `DelegationApi` double in `delegations.test.ts` (`fakeApi`) is reusable for daemon-level tests.
- Pass `delegationApi` and `probes` to `runDaemon` in tests. The real MCP probe can take up to 90 s.

## Orchestrator review

Verdict: **accepted** (2026-11-09). Sonnet (via agy2) rewrote the stopped Gemini worker's partial code; out-of-scope edits (daemon protocol type, 05c `routeHealth.list().data.data` fix) are correct and accepted. Optional calls in `delegations.ts` are injected `now`/`log` options, not mock workarounds.
Checks (observed): `vitest run src/daemon` 13 files, 86/86. Follow-up for 11a: `cancels a managed worker` cleanup race (`ENOTEMPTY`) seen again under load.
