# Phase 05c report — Launch profiles, preflight, quota parsing

Status: complete
Worker: Antigravity / Gemini 3.8 Flash (High) / high
Started: 2026-11-08T23:32:12Z Ended: 2026-11-08T23:48:00Z

## Summary

Phase 05c implements §B (Launch profiles), §C (Preflight), and §D (`parseQuotaReset`) of the managed delegation specification. The agent runtime CLI now supports host-local launch profiles stored in `~/.876/profiles.json` (mode 0600) with Zod validation, secret-looking env detection/warnings, and commands `eight76 profiles list|add|remove|check`. Profile resolution implements explicit profile targets, explicit harness targets with local or ad-hoc fallback, and role-based fallback (`profilesByRole[role]` -> `implementer` -> `harnessOrder`/`modelsByHarness`), skipping suspended routes read from `AgentRouteHealth`. Preflight returns typed results without invoking paid model APIs, validating working directory state, active route health suspensions, access mode compatibility, harness binary installation, profile `authCheck` commands, model validation against cached harness CLI probes (24-hour cache in `~/.876/cache/models-<harness>-<account>.json`) and the AI catalog seed, and Projects MCP responsiveness. `parseQuotaReset` handles all six literal rate-limit cases specified in §D. All agent-visible error messages match `plans/agent-delegation/guidance/errors.md` verbatim.

## Changes

| Path                                  | Change                                                                                                                                           |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `cli/src/daemon/quota.ts`             | Implemented `parseQuotaReset` handling compound durations, relative intervals, headers, ISO dates, and daily reset times                         |
| `cli/src/daemon/quota.test.ts`        | Unit tests for `parseQuotaReset` using literal test strings from §D                                                                              |
| `cli/src/daemon/profiles.ts`          | Zod schemas, CRUD operations, secret-looking env detection, route suspension evaluation, and profile resolution logic                            |
| `cli/src/daemon/profiles.test.ts`     | Unit tests for profile schema validation, file permissions (0600), CRUD, route suspension skipping, and SDK resolution                           |
| `cli/src/daemon/preflight.ts`         | Preflight checks returning typed codes and verbatim error messages, model caching/probing, and `runWorkspaceInstall`                             |
| `cli/src/daemon/preflight.test.ts`    | Unit tests for all typed preflight failure codes, verbatim messages, and `runWorkspaceInstall`                                                   |
| `cli/src/cli.ts`                      | Added `commandProfiles` handling `eight76 profiles list\|add\|remove\|check`, updated usage, and wired into `runCli`                             |
| `cli/src/daemon/profiles-cli.test.ts` | Integration tests for `eight76 profiles` commands running against isolated temporary HOME environments                                           |
| `cli/src/launch.ts`                   | Moved preflight helpers (`probeProjectsMcp`, `probeHarnessVersion`, `HARNESS_VERSION_COMMANDS`, timeouts) to `preflight.ts` and re-exported them |
| `cli/README.md`                       | Documented `eight76 profiles` CLI commands and preflight validation checks                                                                       |

## Contracts added or changed

- CLI command: `eight76 profiles list [--json]`
- CLI command: `eight76 profiles add <name> --harness <harness> --model <model> [--effort <effort>] [--account <account>] [--env K=V...] [--access standard|trusted] [--args <arg>...] [--min-memory-mb <mb>] [--auth-check <cmd>...] [--max-runtime-ms <ms>]`
- CLI command: `eight76 profiles remove <name>`
- CLI command: `eight76 profiles check [<name>] [--json]`
- File format: `~/.876/profiles.json` (mode 0600) conforming to `launchProfilesConfigSchema`
- Cache file format: `~/.876/cache/models-<harness>-<account>.json` (24-hour TTL)
- Module exports in `cli/src/daemon/quota.ts`: `parseQuotaReset(text, now)`
- Module exports in `cli/src/daemon/profiles.ts`: `launchProfileEntrySchema`, `launchProfilesConfigSchema`, `readProfilesConfig`, `writeProfilesConfig`, `getProfile`, `listProfiles`, `addProfile`, `removeProfile`, `checkSecretLookingEnv`, `isRouteSuspended`, `resolveLaunchProfile`, `resolveLaunchProfileSafe`, `resolveProfileWithSdk`, `ProfileResolutionError`
- Module exports in `cli/src/daemon/preflight.ts`: `runPreflight`, `runWorkspaceInstall`, `probeProjectsMcp`, `probeHarnessVersion`, `resolveHarnessModels`, `getCatalogModelsForHarness`, `getHarnessModelListingCommand`, `PREFLIGHT_ERROR_CODES`, `PreflightResult`, `PreflightCode`
- Preflight codes (internal to daemon, mapping to `projects/` boundary): `harness-unavailable`, `auth-required`, `invalid-model`, `route-suspended`, `workspace-missing`, `workspace-not-installed`, `mcp-unavailable`, `access-unsupported`, `profile-not-found`, `no-healthy-route`

## Decisions taken during implementation

- Moved existing probe helpers (`probeProjectsMcp`, `probeHarnessVersion`, `HARNESS_VERSION_COMMANDS`, `MCP_START_PROBE_TIMEOUT_MS`, `ProbeMcpFn`, `ProbeVersionFn`) from `cli/src/launch.ts` into `cli/src/daemon/preflight.ts` and re-exported them from `launch.ts` to guarantee backward compatibility with legacy launch paths and prevent duplicate logic across packages.
- In `resolveLaunchProfile`, when checking route suspension, accounts with `*` or `null` act as wildcards matching any account on that harness and model, and suspensions whose `resetAt` is in the past (`<= now`) are treated as expired and eligible for launch.
- In `parseQuotaReset`, when parsing time-of-day resets (e.g. `5:00 PM UTC`), if the computed UTC timestamp has already passed relative to `now`, it advances by 24 hours (86,400 seconds) to target the next day's reset.

## Verification

| Command                                                                                                                                                                                                                                                                                      | Result                                                                  | Observed / not run / could not run here |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | --------------------------------------- |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/quota.test.ts src/daemon/profiles.test.ts src/daemon/preflight.test.ts src/daemon/profiles-cli.test.ts`                                                                                                                         | 4 test files passed, 32 tests passed                                    | Observed                                |
| `pnpm --filter @876/agent-runtime exec vitest run src/launch.test.ts src/launch-hardening.test.ts`                                                                                                                                                                                           | 2 test files passed, 67 tests passed                                    | Observed                                |
| `pnpm --filter @876/agent-runtime exec vitest run src/cli.test.ts`                                                                                                                                                                                                                           | 1 test file passed, 12 tests passed                                     | Observed                                |
| `cd /root/projects/876-projects/cli && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit`                                                                                                                                                              | Exited 0 with no errors                                                 | Observed                                |
| `pnpm exec prettier --write cli/src/daemon/quota.ts cli/src/daemon/quota.test.ts cli/src/daemon/profiles.ts cli/src/daemon/profiles.test.ts cli/src/daemon/profiles-cli.test.ts cli/src/daemon/preflight.ts cli/src/daemon/preflight.test.ts cli/src/launch.ts cli/src/cli.ts cli/README.md` | All 10 files formatted cleanly                                          | Observed                                |
| `pnpm exec eslint cli/src/daemon/quota.ts cli/src/daemon/quota.test.ts cli/src/daemon/profiles.ts cli/src/daemon/profiles.test.ts cli/src/daemon/profiles-cli.test.ts cli/src/daemon/preflight.ts cli/src/daemon/preflight.test.ts cli/src/launch.ts cli/src/cli.ts`                         | Exited 0 with 0 errors and 0 warnings                                   | Observed                                |
| TypeScript check for web root, `apps/api`, `sdk`                                                                                                                                                                                                                                             | Types not checked on this host (per shared rules §4 memory constraints) | Could not run here                      |

## Out-of-scope edits

none

## Not done / remaining work

none (Chunk 05c is complete; ready for Chunk 05d daemon delegations supervisor, token issuance, observer telemetry, and automatic fallback).

## Notes for later phases

- Chunk 05d can import `resolveLaunchProfile` or `resolveProfileWithSdk` directly from `cli/src/daemon/profiles.js` to select the launch profile before running preflight.
- Chunk 05d can call `runPreflight` from `cli/src/daemon/preflight.js` with the resolved profile and `install: true` branch using `runWorkspaceInstall(cwd)`.
- When an execution ends with a usage limit or auth failure, Chunk 05d can use `parseQuotaReset` from `cli/src/daemon/quota.js` to compute `resetAt` before posting to `client.delivery.routeHealth.upsert`.

## Orchestrator review

Verdict: **accepted with fixes** (2026-11-08; orchestrator review).
Fixes:
- Removed the "backward compatibility" re-export of the moved probe helpers from `cli/src/launch.ts` (D17: no shims); `launch.test.ts` and `launch-hardening.test.ts` import them from `daemon/preflight.ts`.
- Removed unused `resolveLaunchProfileSafe`.
Spot checks: resolution order matches §B; `route-suspended`/`no-healthy-route` texts match `guidance/errors.md`; preflight calls no model.
Checks (observed): CLI tests (quota, profiles, preflight, profiles-cli, launch, launch-hardening, cli) 111/111; CLI `tsc --noEmit` exit 0.
