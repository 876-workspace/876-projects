# Launch offline and check accounts from installs

Issue: PROJ-359 · Plan: Native AI catalog, Phase 5 (part 3 of 3) · Worker: Codex `gpt-6.1-terra` high

## Objective

Delegated launches already resolve through `resolveLaunchWithSdk` (Briefs 05b and 05c, done). Three places still need profiles: `offline-launch.ts`, the account check in `preflight.ts`, and the startup path that creates installs. Switch them, in three passes, and run the named test file after each pass. Don't touch `usage-snapshot.ts`, `keepalive.ts`, `usage-command.ts`, `doctor.ts`, `cli.ts` or `accounts.ts`: Phase 6 removes profiles there.

## Where you work

`/root/wt/native-ai-catalog`, branch `feat/native-ai-catalog`. Edit only `cli/src/daemon/offline-launch.ts` (+ its test), `preflight.ts` (+ its test), `run-command.ts` (+ its test), `launch-target.ts` (+ test) and the daemon startup file that already imports profiles, and the report. Other workers edit `apps/api`, `sdk` and `src`; leave them alone.

## Pass 1: offline launch (`offline-launch.ts`)

Current code, lines ~94 to 146: reads `profiles.json` with `readProfilesConfig`, calls `resolveLaunchProfile({ target, role, profilesConfig })`, picks `route.candidates`, runs `runUsageStep`, builds `profile` with `withRequestedEffort`, then `checkLocalProfileBeforeLaunch({ profiles: { [profileName]: profile }, target: { profile: profileName } })`.

Target: call `resolveLaunchTarget({ target, role, accounts: await readAccountsConfig(env), localModels, availableHarnesses })` directly (no SDK client offline; catalog bindings and model families are omitted), map the result to the same `{ profileName, profile, candidates }` shape `resolveLaunchWithSdk` returns (reuse its mapping function from `launch-target.ts`, exporting it if needed rather than copying), and keep the quota step, `withRequestedEffort` and the `checkLocalProfileBeforeLaunch` call as they are. `LaunchTargetError` becomes the same `Error` message the launch used before. Test: offline launch with an install resolves with no `profiles.json`; unknown model warns and launches.

## Pass 2: account check (`preflight.ts`)

`checkAccountConfig` (line ~1215) refuses with code `'account-config-required'` when a profile has no account entry. With installs every route has an account, so: delete `checkAccountConfig`, the `'account-config-required'` code (line ~328) and its docs mapping (line ~342), and the three call sites (lines ~1238, ~1336, ~1824). Where the account's own checks (binary, auth) lived inside it, keep those checks. Update `preflight.test.ts` only where it asserted the removed code. Don't rename `checkLocalProfileBeforeLaunch` (Phase 6).

## Pass 3: startup import and provenance

1. Daemon startup: when `profiles.json` exists and `accounts.json` has no installs, call `importProfiles` once (it is idempotent and keeps instance settings) and log one line. Find the existing startup hook that reads accounts; add the call there. Test: a home with only `profiles.json` ends with installs after startup.
2. Provenance: `delegations.ts` already records `launchProvenance` (requested and resolved harness, model, effort). For offline launches and `run-command.ts`, record the same fields from the resolved route; read how `delegations.ts` builds them and reuse that helper.

## Checks

From `cli/`, after each pass: `env -u PROJECTS_DAEMON_DIR PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false pnpm exec vitest run <the test files you changed> --maxWorkers=1`. Do not run a typecheck (it is killed on this machine; the orchestrator runs it). Add "Launch from installs, part 3" to `plans/native-ai-catalog-delivery/reports/05-launch-targets.md`: what changed per pass, test counts, anything left.

## Continuation

A first worker made part of these changes on this machine and stopped, wrongly believing another execution shared the tree; none does. Run `git status` and `git diff` first, keep what is correct, and finish every pass that is incomplete. Do not stop to coordinate.
