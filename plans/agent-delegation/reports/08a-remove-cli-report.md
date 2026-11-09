# Phase 08a report — Remove the old launcher from the CLI

Status: complete
Worker: claude / Sonnet 5.5 / default
Started: 2026-11-09 02:35 UTC Ended: 2026-11-09 03:00 UTC

## Summary

The CLI no longer has a launcher. `eight76 agent run`, `agent dispatch`, `agent delegate` and the internal `agent __supervise` / `agent __dispatch` commands are gone, together with `launch.ts`, `supervisor.ts`, `dispatch-supervisor.ts`, `delegation.ts` and `auto-routing.ts`. Anything the daemon still used moved before deletion: the token-renewal timer is now `cli/src/daemon/credential-refresh.ts`, `DelegationSpec` now lives in `cli/src/harnesses/command.ts`, and `cli/src/projects.ts` is cut down to the seven credential calls the daemon makes. Tests for the deleted launcher were removed; the still-relevant cases (child-env scrubbing, secret redaction, MCP start probe, harness version probe, delegated harness command flags, token refresh) were ported next to the code they test. `eight76 mcp doctor` and the MCP build-currency warning now recommend `pnpm --dir <repo> agent-tools:build` (via `agentToolsBuildCommand()`); no `PROJECTS_MCP_REFRESH` remains in `cli/`. CLI suite: 40 files / 435 tests pass; CLI typecheck is clean.

## Changes

| Path | Change |
| ---- | ------ |
| `cli/src/launch.ts`, `supervisor.ts`, `dispatch-supervisor.ts`, `delegation.ts`, `auto-routing.ts` | Deleted. |
| `cli/src/launch.test.ts`, `launch-hardening.test.ts`, `supervisor.test.ts`, `delegated-command.test.ts`, `auto-routing.test.ts`, `auto-routing-command.test.ts`, `fake-harness.integration.test.ts`, `delegation-refresh.test.ts` | Deleted (subject removed); useful cases ported, see below. |
| `cli/src/cli.ts` | Removed `commandAgentDispatch`, `commandAgentDelegate`, `commandAgentRun`, `agentUsage`, `resolveHostRoute`, the `agent run/delegate/dispatch/__supervise/__dispatch` branches, usage lines, and the "internal agent command" stale-build exemption. Doctor recommendation now `agentToolsBuildCommand()`. |
| `cli/src/index.ts` | Dropped exports `defaultSpawn`, `launchAgent`, `runLaunchPreflight`, launch types, `resolveLaunchProjectsConfig`, `LaunchExecutionInput`, `LaunchExecutionUpdate`, `commandAgentDelegate`, `commandAgentDispatch`. |
| `cli/src/projects.ts` | Trimmed to `issueDelegationToken`, `revokeDelegationToken`, `refreshDelegationToken`, `registerObserver`, `mintObserverCredential`, `revokeObserverCredential`, `runtimeOtlpEndpoint`. Removed config resolver, execution/dispatch/prepare/claim/bind/routing/final-report methods. `LaunchProjectsConfig` is now `{ baseUrl, organizationId }`; `credential` is a required option. |
| `cli/src/projects.test.ts` | Rewritten for the remaining client methods. |
| `cli/src/daemon/credential-refresh.ts` (+ `.test.ts`) | New home of `startDelegationRefresh` (moved from `launch.ts`, test moved from `delegation-refresh.test.ts`). |
| `cli/src/daemon/delegations.ts` | Imports `startDelegationRefresh` from `./credential-refresh.js`, `DelegationSpec` from `../harnesses/command.js`; simplified `createLaunchProjectsClient` call. |
| `cli/src/harnesses/command.ts` | Now owns `DelegationSpec`. |
| `cli/src/harnesses/command.test.ts` | Added "structured delegation commands" (Codex, Claude, trusted-access rejection) ported from `delegated-command.test.ts`; sample tracked-launch string changed to `eight76 delegate`. |
| `cli/src/harnesses/adapters.test.ts` | Dropped the `runLaunchPreflight` assertion for non-MCP harnesses. |
| `cli/src/daemon/child-env.test.ts`, `redact.test.ts`, `probe-mcp.test.ts`, `probe-version.test.ts` | New; ported from `launch.test.ts` / `launch-hardening.test.ts`. |
| `cli/src/delegation.test.ts` | Kept (it tests hook launch detection); removed the `workerPrompt` and `harnessIdentity` cases (identity is covered by `harnesses/command.test.ts`). |
| `cli/src/end-reason.ts` | Removed `terminationText` (only the launcher used it). |
| `cli/src/api-version.ts`, `api-version.test.ts`, `build-currency.ts` | Stale-build warning ends with `Rebuild the agent tools with: pnpm --dir <repo> agent-tools:build`; new `agentToolsBuildCommand()`. |
| `cli/src/cli.test.ts` | Removed launcher tests; added test that `agent run|delegate|dispatch|__supervise` print usage and exit 2; doctor test asserts `agent-tools:build` and no `PROJECTS_MCP_REFRESH`. |
| `cli/README.md` | Delegate example no longer uses a non-existent `--issue` flag; wording for managed delegations. |

## Contracts added or changed

- CLI commands removed: `eight76 agent run`, `agent delegate`, `agent dispatch`, `agent __supervise`, `agent __dispatch`. `eight76 agent …` now prints usage and exits 2.
- `@876/agent-runtime` public exports removed (list above); `createLaunchProjectsClient(config: { baseUrl, organizationId }, { credential, fetch? })` is the new signature.
- New internal export `startDelegationRefresh` in `cli/src/daemon/credential-refresh.ts`; new `agentToolsBuildCommand()` in `cli/src/build-currency.ts`.

## Decisions taken during implementation

- `agent delegate` was removed although the chunk text names only `run|dispatch|__supervise`: it is the prepare/claim launcher (uses `prepareDelegation` and `startDetachedSupervisor`) and has no function once those are gone.
- `registration.ts`, `sync.ts`, `registration.test.ts` kept unchanged: setup, connect, doctor, sync and the harness adapters import them.
- `PROJECTS_MCP_REFRESH` was only in `cli.ts` (doctor); `api-version.ts` actually used the SDK constant `MCP_UPDATE_INSTRUCTION` (wrapper-rebuild advice), which I replaced with the `agent-tools:build` command.
- Kept the `Launch*` type names in `projects.ts` to avoid churn in the daemon and tests.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm --filter @876/agent-runtime test` | 40 files, 435 tests passed | observed |
| `cd cli && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit` | exit 0, no errors | observed |
| `pnpm exec prettier --write <changed .ts files>` and `pnpm exec eslint <changed .ts files>` | prettier applied; eslint printed no findings | observed |
| Inventory grep of removed symbols in `cli/src` (`agent run`, `launchAgent`, `PROJECTS_MCP_REFRESH`, `supervisor`) | only the new cli/doctor tests mention them | observed |
| MCP / SDK / API / web typecheck and tests | not run: outside this chunk (MCP typecheck will fail until chunk 08b, see below) | not run |

## Out-of-scope edits

none

## Not done / remaining work

- `mcp/src/delegation-tools.ts` (and `delegation-tools.test.ts`) import `commandAgentDelegate` and `commandAgentDispatch` from `@876/agent-runtime`; those exports are gone, so the MCP package will not compile until the MCP chunk removes those tools. `mcp/src/delegate-tools.ts` only uses `buildNativeWorkerCommand`, `daemonEntryOf`, `hostEnvironmentFromProcess`, which remain.
- Other files that still mention removed commands/symbols (owned by other chunks): `mcp/src/vocabulary-instructions.test.ts`, `sdk/src/guidance/seed.ts`, `docs/architecture/agent-delegation.md`, `docs/architecture/projects-live-view-v2.md`, `.agents/skills/delegation/SKILL.md`, `.agents/skills/delegation/references/cli.md`, `src/features/agents/presence/*.test.*` (check whether these are only fixture strings).
- SDK `MCP_UPDATE_INSTRUCTION` in `sdk/src/client-compat.ts` still describes the old rebuilding launcher ("Restart the harness so the 876-projects-mcp launcher rebuilds..."); `mcp/src/doctor.ts`, `mcp/src/format.ts` and the CLI's compat-failure message (`evaluateClientCompatibility`) still show it. Needs updating in the SDK/MCP chunk.
- Codex MCP env forwarding (`forwardCodexMcpEnv`, which added `-c mcp_servers.876-projects.env_vars=[...]` so a Codex worker's delegation token reaches its MCP server) was deleted with `launch.ts`. The daemon delegation path never used it. If Codex workers launched by `eight76 delegate` do not receive `PROJECTS_*` in their MCP server, re-add equivalent logic in `cli/src/daemon/delegations.ts` (verify first; not in this chunk's scope).
- `cli/src/delegation.test.ts` now only tests hook launch detection; a rename to something like `integration/hook-delegate-detection.test.ts` would be tidier.

## Notes for later phases

- `startDelegationRefresh(projects: Pick<LaunchProjectsClient,'refreshDelegationToken'>, tokenId, parentExecutionId, ttlSeconds, expiresAt, warnings)` returns an async stop function.
- `buildChildEnv`, `redactSecrets`, `probeProjectsMcp`, `probeHarnessVersion` already lived in `cli/src/daemon/*` and now have direct tests there.
- `hook-run.ts` ignores any `eight76 …` command generically, so no hook change was needed.

## Orchestrator review

Verdict: **accepted** (2026-11-09; implemented by a Sonnet subagent).
