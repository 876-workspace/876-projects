# Resolve delegated launches through one seam

Issue: PROJ-359 · Plan: Native AI catalog, Phase 5 (continuation, part 2 of 3) · Worker: Codex `gpt-6.1-terra` high

## Objective

`delegations.ts` and `offline-launch.ts` still resolve a launch through profiles (`resolveProfileWithSdk`). Add one function in `launch-target.ts` that resolves from the install entries and returns the shape those callers already use, then switch the two callers to it. This is the seam that Brief 05c builds on. Don't change anything else.

## Where you work

`/root/wt/native-ai-catalog`, branch `feat/native-ai-catalog`. Files you may edit: `cli/src/daemon/launch-target.ts`, `launch-target.test.ts`, `delegations.ts`, `delegations.test.ts`, and `cli/src/daemon/profiles.ts` for one change only: the `code` union of `ProfileResolutionError` gains `'no-install'` and `'effort-unsupported'` so a `LaunchTargetError` keeps its code. Also the report file named under Deliverables. Nothing else. `offline-launch.ts` is not in this Brief: it has no SDK client and is handled by Brief 05c. Read `launch-target.ts` first: it holds `resolveLaunchTarget`, `LaunchTarget`, `LaunchRoute` and `ResolvedLaunch` from the first pass of Brief 05.

## Current code

- `delegations.ts` around line 613: `resolved = await resolveProfileWithSdk(host, projects, organizationId, { target, role, policy: routing.data?.policy, rules, briefSize, now })`, inside a `try` that turns `ProfileResolutionError` into `failStartup`. Then `let { profileName, profile } = resolved`, and `resolved.candidates.map(...)` calls `resolveProfileAccount(host, candidate.profile, ...)` at line ~656.
- `profiles.ts` line 659: `resolveProfileWithSdk(env, client, orgId, input)` reads `profiles.json`, looks up `catalogFamilies`, and calls `resolveLaunchProfile`. It returns `ResolvedProfileResult = { profileName, profile, isAdHoc, candidates }`. `candidates` is `Array<{ profileName, profile, ... }>`; keep the same element shape.
- `offline-launch.ts` line ~98 calls the same function.
- `launch-target.ts` `resolveLaunchTarget(input)` is pure. Its input takes `accounts`, `policy`, `rules`, `briefSize`, `catalog`, `localModels`, `modelFamilies`, `now`.

## Target shape

In `launch-target.ts`, add:

```ts
export async function resolveLaunchWithSdk(
  env: HostEnvironment,
  client: { delivery: { catalog: CatalogResolver } },
  orgId: string,
  input: {
    target?: LaunchTarget & { profile?: string }
    role?: string
    policy?: { harnessOrder?: string[]; modelsByHarness?: Record<string, string> }
    rules?: ModelPolicyRules
    briefSize?: BriefSize | null
    now?: number
  }
): Promise<ResolvedProfileResult>
```

It reads `accounts.json` with `readAccountsConfig`, builds `localModels` the way `resolveProfileWithSdk` and `preflight.ts` `resolveHarnessModels` do, gets `modelFamilies` the way `catalogFamilies` does (do not pass `catalog` bindings or `policy.routesByRole`; the SDK attribution response and routing policy schema have neither, and the resolver treats both as optional), calls `resolveLaunchTarget`, and maps the result:

| Field of the result | Value |
| --- | --- |
| `profileName` | `resolved.label` (`<instanceId>·<model>[·<effort>]`) |
| `profile` | a `LaunchProfileEntry` built from `resolved.route` (harness, account = `accountKey`, model, effort, access, env, rootSandbox, args, minMemoryMb, authCheck, maxRuntimeMs, runtime, environmentUrl, providerInstanceId, workspaceStrategy) |
| `isAdHoc` | `true` when the route has no instance entry |
| `candidates` | one element per candidate route, same mapping |

A `LaunchTargetError` becomes a `ProfileResolutionError` with the same `code` and `message`, so the existing `failStartup` branch keeps working. If `input.target.profile` is set, ignore it and add the warning `--profile is no longer used; pass --model, --effort and --account.` to the result (put it where `delegations.ts` already collects warnings; read the file).

The `profile` object is a stand-in until Phase 6 deletes the profile types. Don't rename the downstream `profile` variables in this Brief.

## Requirements

1. Add `resolveLaunchWithSdk` as above.
2. `delegations.ts`: call it instead of `resolveProfileWithSdk`, with the same arguments. Nothing else in the file changes except what the compiler requires.
3. `profiles.ts`: add the two codes to the `ProfileResolutionError` code union. Change nothing else there.
4. Tests: in `launch-target.test.ts`, cover `resolveLaunchWithSdk` for model only (two installs, so two candidates), an explicit account, an unknown model (warns, doesn't refuse), `--profile` ignored with the warning, and a `LaunchTargetError` mapped to a `ProfileResolutionError`. Update `delegations.test.ts` only where a test asserted `profile-not-found` or required `profiles.json`; give those tests an `accounts.json` instead. Don't weaken any other assertion.

## Constraints

- Before any command, set `PROJECTS_DATABASE_URL` and `PROJECTS_DIRECT_DATABASE_URL` to `postgresql://invalid:invalid@127.0.0.1:9/none`.
- Never write the real `~/.876/accounts.json` or `profiles.json`. Tests use temp homes.
- Don't run `pnpm install`, `pnpm add` or anything that rewrites `node_modules`. Run vitest and tsc with `PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false`.
- Typecheck once, at the end: `NODE_OPTIONS=--max-old-space-size=3072 node node_modules/typescript/bin/tsc --noEmit -p .` from `cli/`, judged by exit code. Don't call `eight76 heavy`.
- Vitest from `cli/` by path with `--maxWorkers=1`: `launch-target`, `delegations`. Some daemon tests already fail on `origin/main` (eligibility, fleet-board, engine cancellation, `fleet-acceptance.*`, `incident-replay`, one in `delegations.test.ts`); list what you see and say which are those.
- Pre-launch: no compatibility aliases or version fields. The stand-in `profile` object is the one allowed shim, and Phase 6 deletes it.
- Don't commit, push, switch branches, stash or reset.

## Verification

The `tsc` exit code, and each vitest command with its counts. `offline-launch.ts` keeps calling `resolveLaunchProfile` until 05c, so the typecheck stays green.

## Deliverables

Append a "Part 2" section to `plans/native-ai-catalog-delivery/reports/05-launch-targets.md` with Changes, Changed files, Verification and anything you left undone.


## Correction after the first attempt

The first worker stopped on two contract mismatches. Both are settled: pass no `catalog` bindings and no `routesByRole` (leave them undefined). Do not change SDK schemas. Implement the seam, the `delegations.ts` switch and the tests, and finish the whole Brief.
