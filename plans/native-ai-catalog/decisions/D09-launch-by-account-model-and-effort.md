# A launch names a model and effort; accounts replace launch profiles

## Context

`~/.876/profiles.json` on hz-main holds 31 profiles. Each fixes a harness, an account, a model, an effort and the install's environment (`CLAUDE_CONFIG_DIR`, `CODEX_HOME`, `HOME`). `~/.876/accounts.json` already holds every account (`accounts`) and every install (`instances`, each with `harness`, `accountKey`, `configDir`, `env`). `resolveLaunchProfile` in `cli/src/daemon/profiles.ts` refuses in three places:

- an unknown `--profile` (`profile-not-found`, "No launch profile named ...");
- `--model` without `--harness` when no profile has that model ("No local launch profile matches model ...");
- `--harness` with `--account` when no profile has that account ("No local launch profile matches account ...").

`checkAccountConfig` in `cli/src/daemon/preflight.ts` also refuses an ad-hoc harness launch when several accounts exist for the harness (`account-config-required`). The 2026-12-03 decision "Launch profiles name installs; model and effort come from the request" (plan `delegation-service`, D02) made model and effort override the profile, but kept profiles as the install registry and named a separate install registry (PROJ-288) as the long-term fix. The owner never approved refusing unknown profiles and wants profiles gone.

## Decision

- **Launch target:** `{ model?, effort?, harness?, account? }`. `eight76 delegate`, `eight76 run`, the `delegate.start` workflow and the MCP delegation tools accept exactly these. `--profile` is removed.
- **Install registry:** `accounts.json` `instances` are the installs. A new module `cli/src/daemon/launch-target.ts` resolves a target to `{ harness, account, instance, model, effort, env, access, rootSandbox }`.
- **Harness choice:** an explicit `--harness` or the harness of an explicit `--account`'s install wins. Otherwise the harnesses that expose the model, from the server catalog's harness-model bindings (`GET /ai-catalog/harness-models?modelKey=`) and then the local discovered model list, in the routing policy order (D10). A model no harness is known to expose launches on the policy's first harness, with a warning.
- **Account choice:** an explicit `--account` wins. Otherwise every install of the chosen harness is a candidate, ranked by the existing usage step (quota and route health), as today.
- **Model and effort:** the requested values are passed to the harness exactly. A model alias (`sol`, `opus`) resolves through the catalog. Unknown model or effort warns and launches (D07). An effort the harness cannot take on its command line is refused with the harness name, as `withRequestedEffort` does today.
- **Per-install settings** a profile carried (`access`, `rootSandbox`, `args`, `minMemoryMb`, `maxRuntimeMs`, `authCheck`, `runtime: 't3'`, `environmentUrl`, `providerInstanceId`) move onto the install entry in `accounts.json` as optional fields.
- **Migration:** `eight76 accounts import-profiles` (run once by the daemon on start when `profiles.json` exists) moves each profile's install settings onto the matching instance and renames `profiles.json` to `profiles.json.migrated`. Model and effort in profiles are dropped; routing defaults move to the server policy (D10).
- **Removed:** `cli/src/daemon/profiles.ts` resolution, `eight76 profiles` commands, `--profile` flags, `profilesByRole`, the `profile-not-found` and `account-config-required` refusals.

## Rationale

Profiles duplicated the install registry and multiplied with every model and effort. The orchestrator names what it wants; the service decides where it runs. This finishes the direction of the 2026-12-03 decision.

## Alternatives considered

- Keep profiles as optional shortcuts: pre-launch rule is no compatibility layers, and shortcuts reintroduce the refusal paths.
- Make the server pick the install: the server cannot see local installs; the daemon already ranks them.

## Consequences

Phases 5 and 6. `Execution.rawProfile` stops being written; the column is dropped in Phase 6. Keep-alive, usage collection and doctor read installs instead of profiles. PROJ-115's checks apply to installs.
