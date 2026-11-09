# Phase 10b report — T3 runtime adapter

Status: complete

## Summary

Built the daemon T3 runtime adapter from the 10a findings. A launch profile with `runtime: "t3"` makes `startDelegation` call `t3_thread_launch` (worker preamble plus `876 brief: <id>` after its first line), bind `{ provider: t3, authority: external, threadRef, runRef }`, set `running`, then observe with `t3_thread_wait` (≤10 min per call) and `t3_thread_read(activity)`. Terminal states map to `exited` with an end reason, heartbeats go out while waiting, and `cancel` falls through to `t3_thread_interrupt`. No local process, preflight probe or delegation token is used. `eight76 t3 connect` stores the pairing-code PKCE token in `~/.876/t3-credentials.json` (0600). It was not run against a real T3.

## Changes

| Path                                                                                      | Change                                                                                                                             |
| ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `cli/package.json`, `pnpm-lock.yaml`                                                      | Added `@modelcontextprotocol/client` 2.0.0 (hand-edited one lockfile importer entry; a filtered install rewrote unrelated entries) |
| `cli/src/daemon/runtimes/t3.ts`                                                           | Adapter: launch, bind, observe, status mapping, cancel, `t3-not-connected`                                                         |
| `cli/src/daemon/runtimes/t3-credentials.ts`                                               | Credential file read/write (per normalized URL, expiry checked)                                                                    |
| `cli/src/daemon/runtimes/t3-connect.ts`                                                   | register → decision (pairing-code) → token flow                                                                                    |
| `cli/src/daemon/profiles.ts`                                                              | Optional `runtime`, `environmentUrl`, `providerInstanceId`, `workspaceStrategy`; t3 requires `environmentUrl`                      |
| `cli/src/daemon/delegations.ts`                                                           | Dispatch to the T3 adapter before preflight and token issuance                                                                     |
| `cli/src/daemon/index.ts`                                                                 | `cancel` also routes to the T3 adapter                                                                                             |
| `cli/src/daemon/preflight.ts`                                                             | `runPreflight` returns ok for t3 profiles (so `profiles check` never probes a local binary)                                        |
| `cli/src/cli.ts`                                                                          | `eight76 t3 connect`; `profiles add --runtime t3 --environment-url …`                                                              |
| `cli/src/daemon/runtimes/t3.test.ts`                                                      | Fake in-process HTTP MCP server tests                                                                                              |
| `docs/architecture/harness-capture-contracts.md`, `docs/architecture/agent-delegation.md` | T3 Code sections updated                                                                                                           |

## Contracts added or changed

Profile schema fields above. Startup failure code `t3-not-connected` (message from `guidance/errors.md`, end reason `auth`).

## Decisions taken during implementation

- T3 profiles still carry `harness` (`t3`) and `model` (`default` unless given) so route-health keys and the existing schema keep working; `HarnessId` is not extended.
- `t3_thread_launch` argument names for `providerInstanceId` and `model` are not confirmed by 10a (only `message`, `workspaceStrategy`, `scratch` are). They are sent only when the profile sets them. Verify against a real T3 before relying on them.
- Default `workspaceStrategy` is `existing_worktree`.
- Five consecutive `t3_thread_wait` failures mark the delegation `lost`.
- Observation state lives in daemon memory; a daemon restart stops observing and cancelling live T3 threads (documented).
- Result parsing accepts `structuredContent`, else JSON in the first text part.

## Verification

| Command                                                                                                    | Result                                                                                                      | Observed                    |
| ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | --------------------------- |
| `pnpm exec vitest run src/daemon/runtimes` (cli)                                                           | 6 passed                                                                                                    | observed                    |
| `pnpm exec vitest run src/daemon` (cli)                                                                    | 117 passed, 1 failed (`daemon.integration` maxRuntimeMs cleanup `ENOTEMPTY`); rerun of that file: 12 passed | observed (flaky, unrelated) |
| `pnpm exec vitest run src/daemon/runtimes src/daemon/profiles src/daemon/delegations src/daemon/preflight` | 43 passed                                                                                                   | observed                    |
| `pnpm exec tsc --noEmit` (cli)                                                                             | clean after fixing a test cast                                                                              | observed                    |
| `prettier --check` on changed files                                                                        | clean                                                                                                       | observed                    |
| `eight76 t3 connect` against a real T3                                                                     | not run (per brief)                                                                                         | not-run                     |

## Out-of-scope edits

`cli/src/daemon/preflight.ts` (one-line t3 early return) and `pnpm-lock.yaml` (required for the dependency).

## Not done / remaining work

- Real-T3 verification of launch argument names and result shapes.
- Persisting T3 bindings across daemon restarts.
- `docs_check` / issue updates not run.
