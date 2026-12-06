# Resolve launches from accounts, model and effort

Issue: PROJ-359 · Plan: Native AI catalog, Phase 5 · Worker: Codex `gpt-6.1-terra` high

## Objective

A launch names what it wants: `{ model?, effort?, harness?, account? }`. The daemon finds where it runs from the installs in `~/.876/accounts.json`. Launch profiles are no longer read for resolution, and an unknown model or a missing profile never refuses a launch. Per-install settings that profiles carried move onto install entries, and a one-time import moves existing profiles. Phase 6 deletes the profile code, flags and commands. This phase replaces the resolution path and makes every launch use it.

## Where you work

Only in `/root/wt/native-ai-catalog` (branch `feat/native-ai-catalog`, Phases 1–4 committed). Before you start, run `git log --oneline origin/main -5 -- cli/src/daemon` and tell the orchestrator in your report if `origin/main` changed `cli/src/daemon/{profiles,delegations,preflight,accounts}.ts` since the branch point (`bd3dfa2ce`).

Read `D07`, `D08`, `D09` and `D10` in `plans/native-ai-catalog/decisions/`, and `plans/delegation-service/plan.md` (the previous decision on profiles, for history).

## Facts you need (verified 2026-12-06)

**`cli/src/daemon/profiles.ts` (723 lines)**

- `launchProfileEntrySchema` (line 20) fields: `runtime`, `environmentUrl`, `providerInstanceId`, `workspaceStrategy`, `harness`, `account`, `model`, `effort`, `access`, `env`, `rootSandbox`, `args`, `minMemoryMb`, `authCheck`, `maxRuntimeMs`.
- `TargetSpec` is `{ profile?, harness?, account?, model?, effort?, access? }`.
- `ResolveLaunchProfileInput` has `{ target, role, profilesConfig, profilesByRole, harnessOrder, modelsByHarness, rules, briefSize, modelFamilies, now }`.
- `ResolvedProfileResult` is `{ profileName, profile, isAdHoc, candidates }`.
- `resolveRoute` (line 473) refuses three times with `profile-not-found`:
  - an unknown `target.profile`;
  - `target.model` without a harness and with no profile for that model;
  - `target.harness` + `target.account` with no profile for that account.
- `resolveRoute` falls back to an ad-hoc profile for a harness with no profiles, and to `profilesByRole`, then `harnessOrder`/`modelsByHarness`.
- Other parts of `profiles.ts`:
  - `withRequestedEffort` (line 361) refuses an effort the harness can't take;
  - `harnessSupportsEffort` (line 346);
  - `checkModelEffortPair` (line 388) and `MODEL_EFFORT_SUFFIX`;
  - `isRouteSuspended` (line 250);
  - `resolveProfileWithSdk` (line 659), which also looks up model families for family policy selectors (`catalogFamilies`).

**Callers of resolution**

- `cli/src/daemon/delegations.ts:613` (`resolveProfileWithSdk`, then the usage step ranks `resolved.candidates` with `resolveProfileAccount`).
- `cli/src/daemon/offline-launch.ts:98`.
- `cli/src/native-worker-command.ts:72`.
- `cli/src/daemon/preflight.ts:1821` (`checkLocalProfileBeforeLaunch`).
- `cli/src/daemon/run-command.ts` builds launch targets and calls `catalogHarnessKey`.

**`cli/src/daemon/accounts.ts`**

- `localInstanceEntrySchema` (line 71) has `{ id, harness, accountKey, configDir?, env?, apiKeyEnv?, t3InstanceId?, confidence? }`.
- `accountsConfigSchema` is `{ accounts, instances }`, read by `readAccountsConfig` (line 166) from `~/.876/accounts.json`.
- `ACCOUNT_CONFIG_VARIABLES` (line 874) is `{ claude: CLAUDE_CONFIG_DIR, agy: HOME, codex: CODEX_HOME }`. `missingAccountConfig` and `resolveProfileAccount` map a profile to its account.
- `detectAccounts` (line 611) discovers installs.
- `cli/src/daemon/accounts-command.ts` holds `eight76 accounts` subcommands (dispatched from `cli/src/cli.ts:2791`).

**`cli/src/daemon/preflight.ts`**

- `checkAccountConfig` (around line 1245) refuses `account-config-required` when several installs exist for a harness and the profile doesn't set the config variable. `validateHarnessModel` (line 1174) warns on unknown models ("launching anyway").
- `resolveHarnessModels` (line 820) returns the harness's locally discovered model list (cached probe of `agy models`, `opencode models` and so on). `getHarnessModelListingCommand` is at line 481.
- `PREFLIGHT_ERROR_CODES` includes `profile-not-found` and `account-config-required`.

**Local data on hz-main**

- `~/.876/accounts.json` instances, keyed by ID:
  - `claude` (`configDir /root/.claude`), `claude2` (`/root/.claude-account2`) and `claude3` (`/root/.claude-account3`);
  - `codex` (`/root/.codex`);
  - `agy` (`/root/.gemini`), and `agy2`, `agy3` and `agy4` (`configDir /root/agyN-home/.gemini`, `env { HOME: /root/agyN-home }`).
  - Check the real `env` on each; Claude instances may carry `CLAUDE_CONFIG_DIR`.
- `~/.876/profiles.json` holds 31 profiles, for example:
  - `agy2-neon`: harness `agy`, model `gemini-4-neon-high`, account `agy2`;
  - `codex-terra-high`: harness `codex`, model `gpt-6.1-terra`, effort `high`;
  - `claude2-sonnet-high` and `agy4-hydrogen` (`gemini-4-hydrogen-xhigh`).
  - Read both files; never write them in tests. Tests use temp homes.

**Catalog**

- `GET /v1/organizations/:org/ai-catalog/harness-models?modelKey=<key>` lists harness bindings for a model. Its SDK method is `delivery.catalog.harnessModels` in `sdk/src/resources/delivery.ts:2746`.
- Binding rows carry `harnessKey` as the catalog key (`antigravity`, `claude-code`, `codex-cli`). Map it with `launchHarnessId` from `cli/src/harness.ts`.
- `GET .../ai-catalog/resolve` resolves aliases (`sol` and so on) and, after Phase 3, returns `impliedEffort`.
- Phase 4 set `effortInModelId: true` on the `antigravity` harness and seeded bindings such as `gemini-4-neon-high` with `impliedOptions.effort`.
- `HARNESS_LAUNCH_PROFILES.agy` (`sdk/src/ai-catalog/seed/harnesses/launch-profiles.ts:250`) has `effortFlags: ['--effort']` and `modelFlags: ['--model']`.

## Requirements

1. **New module `cli/src/daemon/launch-target.ts`.**

   ```ts
   export type LaunchTarget = { model?: string; effort?: string; harness?: string; account?: string; access?: 'standard' | 'trusted' }
   export type LaunchRoute = {
     harness: HarnessId; instanceId: string | null; accountKey: string | null
     model: string; effort?: string; rawModelIdentifier: string
     access?: 'standard' | 'trusted'; env?: Record<string, string>; rootSandbox?: boolean
     args?: string[]; minMemoryMb?: number; authCheck?: string[]; maxRuntimeMs?: number
     runtime?: 'process' | 't3'; environmentUrl?: string; providerInstanceId?: string
     workspaceStrategy?: 'worktree' | 'existing_worktree' | 'root'
   }
   export type ResolvedLaunch = { route: LaunchRoute; label: string; candidates: LaunchRoute[]; warnings: string[] }
   export class LaunchTargetError extends Error { code: 'no-install' | 'effort-unsupported' | 'invalid-model' | 'route-unavailable' }
   ```

   `label` is the display name used in logs and status: `<instanceId>·<model>[·<effort>]`, or `<harness>·<model>` when the harness has no install entry.
2. **`resolveLaunchTarget({ target, role, accounts, policy, rules, briefSize, catalog, localModels, modelFamilies, now })`**, a pure function with its I/O injected:
   - **Model:**
     - Use `target.model`, resolved through the catalog when it's an alias.
     - On a harness with `effortInModelId`, when `target.model` ends in a canonical effort suffix and `target.effort` is empty, split it into model and effort.
     - When the target has no model, walk the policy (requirement 5).
   - **Harness:**
     - An explicit `target.harness` wins; otherwise the harness of the explicit `target.account`'s install.
     - Otherwise the harnesses that expose the model: the catalog bindings for the model, mapped to launch IDs, plus harnesses whose local model list (`localModels[harness]`) contains the model. Order them by `policy.harnessOrder`, then by the order in `HARNESS_LAUNCH_PROFILES`, and skip harnesses with no install and no binary.
     - A model no harness is known to expose goes to the first harness in `harnessOrder` that has an install, with the warning `Model "<m>" is not in the catalog or any harness model list; launching on <harness>.`.
   - **Account:**
     - An explicit `target.account` selects that instance (match the instance `id` first, then `accountKey`).
     - Otherwise every instance of the chosen harness is a candidate. The usage step in `delegations.ts` ranks candidates by quota and route health, as it does today with profile candidates.
     - A harness with no instance entries gets one implicit candidate (`instanceId: null`, no env), like today's ad-hoc profile.
   - **Effort:**
     - Pass the requested effort exactly.
     - If the harness can't take an effort on its command line (`harnessSupportsEffort`, moved into this module), throw `effort-unsupported` with the harness name.
     - Effort-in-model harnesses: when `localModels[harness]` contains `<model>-<effort>`, set `rawModelIdentifier` to it and send no effort flag. Otherwise keep `rawModelIdentifier = model` and pass the effort with the harness's effort flag. Verify `agy --help` for `--effort` (read-only) and record the result in the report.
     - Add `effortInModelId?: boolean` to the harness launch profile schema (`sdk/src/ai-catalog/seed/harnesses/launch-profile.ts`) and set it on `agy`, so the CLI doesn't need the server for this.
   - **Never refuse for:** an unknown model, an unknown effort, a missing profile, or several installs without an explicit account. The only refusals are:
     - an empty or malformed model token (`isValidModelToken`);
     - `effort-unsupported`;
     - an explicit account with no install (`no-install`, listing the installs that exist);
     - the model policy denying every candidate (`route-unavailable`, keeping today's message).
   - **Per-install settings:** `env`, `rootSandbox`, `args`, `minMemoryMb`, `authCheck`, `maxRuntimeMs`, `access`, `runtime`, `environmentUrl`, `providerInstanceId` and `workspaceStrategy` come from the instance entry (requirement 3). The instance's `env` is applied as it is; `configDir` sets `ACCOUNT_CONFIG_VARIABLES[harness]` when `env` doesn't already set it.
3. **Install entries carry launch settings.** Extend `localInstanceEntrySchema` with the optional fields listed in requirement 2's last bullet, using the same types as `launchProfileEntrySchema`. Run `checkSecretLookingEnv` on `env` when writing.
4. **One-time import:**
   - Add `eight76 accounts import-profiles [--dry-run]` in `accounts-command.ts`. For each profile, find the instance with the same `harness` and `account` (or the same config variable value in `env`). Copy the install settings onto it, keeping existing instance values. Then rename `profiles.json` to `profiles.json.migrated`.
   - Model and effort aren't copied. Print each profile's model and effort with the instance it maps to, so the operator can put defaults into the routing policy.
   - Profiles that match no instance create one (`id` = profile name, `harness`, `accountKey` = the profile's `account` or the profile name, `env`). Report them.
   - The daemon calls the same function once on start when `profiles.json` exists.
5. **Policy walk, when the target has no model:**
   - The server policy today has `profilesByRole`, `harnessOrder` and `modelsByHarness`; Phase 6 adds `routesByRole`. In this phase, read `policy.routesByRole` if present and otherwise use `modelsByHarness` in `harnessOrder` order. Ignore `profilesByRole`.
   - Skip candidates the model rules deny (`checkModelPolicy`, as `resolveRoute` does) or whose harness has no install.
   - Phase 6 removes `profilesByRole` from the schema.
6. **Switch every caller to `resolveLaunchTarget`:** `delegations.ts`, `offline-launch.ts`, `native-worker-command.ts`, `preflight.ts` (`checkLocalProfileBeforeLaunch` becomes `checkLaunchTargetBeforeLaunch`) and `run-command.ts`.
   - Downstream code that took a `LaunchProfileEntry` takes a `LaunchRoute`: the command builder, preflight checks, usage step, keep-alive, root sandbox and the T3 runtime. Rename parameters from `profile` to `route` where you touch them.
   - The usage step's candidate ranking keeps its behaviour. `resolveProfileAccount` becomes `routeAccount(route)`, which returns the instance's `accountKey` and account ref.
   - `--profile` is still parsed in this phase but is ignored with a warning: `--profile is no longer used; pass --model, --effort and --account.`. Phase 6 removes the flag.
7. **Remove the refusals:**
   - Delete `checkAccountConfig` and the `account-config-required` code.
   - The `profile-not-found` code is no longer produced. Leave it in the union only until Phase 6 deletes the type.
   - `validateHarnessModel` keeps its warning.
8. **What the server sees.** The execution's launch provenance records:
   - `modelKey` = the canonical model;
   - `rawModelIdentifier` = the identifier passed to the harness;
   - `reasoningEffort` = the effort, even when it went inside the model name;
   - the instance's `accountKey`.

   Find where `delegations.ts` sends `rawProfile`. Send `null` (Phase 6 drops the column) and send `label` in the existing display field if one exists.
9. **Tests**, in `cli/src/daemon/launch-target.test.ts` and updated caller tests:
   - model only, with catalog bindings on two harnesses, where `harnessOrder` decides;
   - model only, known only from the local list;
   - unknown model, which warns and launches on the first harness;
   - an alias resolved through the catalog;
   - harness only, using `modelsByHarness`;
   - account only;
   - `agy` with `gemini-4-neon` and `high`, giving `gemini-4-neon-high` and no effort flag, when listed;
   - `agy` with `gemini-4-neon-high` passed as the model, split into model and effort;
   - effort on a harness without effort support, refused;
   - several installs without an account, which gives several candidates and no refusal;
   - an explicit unknown account, `no-install`;
   - a policy denying everything, `route-unavailable`;
   - import-profiles: settings copied, unmatched profile creates an instance, file renamed, idempotent on a second run.

## Constraints

- Before any command, set `PROJECTS_DATABASE_URL` and `PROJECTS_DIRECT_DATABASE_URL` to `postgresql://invalid:invalid@127.0.0.1:9/none`.
- Never write the real `~/.876/accounts.json` or `profiles.json`, and never run `eight76 accounts import-profiles` without `--dry-run` on this machine. The orchestrator runs it after merge.
- Read-only harness commands only (`agy --help`, `agy models`).
- Don't edit `apps/**`, `src/**` (web) or `sdk/src/agent-configuration.ts` (Phase 6). In `sdk/`, edit only `sdk/src/ai-catalog/seed/harnesses/launch-profile.ts` and `launch-profiles.ts`.
- Don't edit `mcp/**` (Phase 6).
- Pre-launch: no compatibility aliases, re-exports or version fields.
- Heavy commands only through `eight76 heavy --class check -- <command>`; vitest by path with `--maxWorkers=1`.
- Don't commit, push, switch branches, stash or reset.

## Out of scope

Deleting `profiles.ts`, the `eight76 profiles` commands and `--profile` (Phase 6). `routesByRole` in the SDK and API (Phase 6). The `rawProfile` column (Phase 6).

## Verification

Run and report each with its real output:

- `pnpm --dir cli typecheck`
- `pnpm --filter @876/projects typecheck`
- `npx vitest run cli/src/daemon/launch-target.test.ts cli/src/daemon/delegations cli/src/daemon/preflight cli/src/daemon/offline-launch cli/src/daemon/accounts --maxWorkers=1` (run from `cli` with matching paths if needed)
- `node cli/dist/...` isn't needed. Run `pnpm --dir cli exec tsx src/index.ts accounts import-profiles --dry-run` (or the CLI's dev entry; check `cli/package.json`) against the real home, and paste its output.
- `agy --help | grep -i effort` output.

## Deliverables

Write `plans/native-ai-catalog/reports/05-launch-targets.md`: Summary, Changes, Changed files, the import dry-run output, Verification table, Deviations, Known limitations. Include a table of how these resolve:

- `--model gpt-6.1-terra --effort high`
- `--model gemini-4-neon --effort high --account agy3`
- `--model claude-sonnet-5-5 --effort high --account claude2`
- `--model unknown-model-x`
- `--harness codex`
