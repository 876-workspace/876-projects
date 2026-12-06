# Connect the launch target resolver to every launch

Issue: PROJ-359 · Plan: Native AI catalog, Phase 5 (continuation) · Worker: Codex `gpt-6.1-terra` high

## Objective

The first pass of Brief 05 wrote the resolver and the profile import but did not connect them to launches. Finish Brief 05: every launch resolves through `resolveLaunchTarget`, the refusals are gone, and the provenance records the model, raw identifier, effort and account. Do not replay the finished parts.

## Where you work

`/root/wt/native-ai-catalog`, branch `feat/native-ai-catalog`. Read these first, in full: `briefs/05-launch-targets.md` (the requirements are still the contract), the report `reports/05-launch-targets.md` (what exists), and Decisions D07, D08, D09 and D10, all in `plans/native-ai-catalog-delivery/`. Then read `cli/src/daemon/launch-target.ts`, `import-profiles.ts` and their tests, which the first pass wrote.

## What is already done (committed)

`launch-target.ts` with `resolveLaunchTarget` and its tests, `import-profiles.ts` with the `eight76 accounts import-profiles` command and tests, the install settings on `localInstanceEntrySchema`, and `effortInModelId` on the `agy` launch profile. Brief 05 requirements 1 to 5 and the tests for them. Check them against the Brief, and fix gaps you find, but don't rewrite them.

## What is left

Brief 05 requirements 6, 7 and 8, and the verification:

1. Switch `delegations.ts`, `offline-launch.ts`, `native-worker-command.ts`, `preflight.ts` (`checkLocalProfileBeforeLaunch` becomes `checkLaunchTargetBeforeLaunch`) and `run-command.ts` to `resolveLaunchTarget`. Downstream code takes a `LaunchRoute`, not a `LaunchProfileEntry`: the command builder, preflight checks, usage step, keep-alive, root sandbox and the T3 runtime.
2. `resolveProfileAccount` becomes `routeAccount(route)`. The usage step's candidate ranking keeps its behaviour.
3. `--profile` is still parsed but ignored with the warning `--profile is no longer used; pass --model, --effort and --account.`.
4. Delete `checkAccountConfig` and the `account-config-required` code. `profile-not-found` is no longer produced.
5. The daemon runs the import once on start when `~/.876/profiles.json` exists. In tests it must use a temp home.
6. The execution's launch provenance records `modelKey`, `rawModelIdentifier`, `reasoningEffort` (even when the effort went inside the model name) and the instance's `accountKey`. `rawProfile` is sent as null.
7. Update the caller tests so none depends on a profile being required. Don't weaken a test to make it pass; change the expectation only where it asserted a refusal that is gone.

## Constraints

- Before any command, set `PROJECTS_DATABASE_URL` and `PROJECTS_DIRECT_DATABASE_URL` to `postgresql://invalid:invalid@127.0.0.1:9/none`.
- Never write the real `~/.876/accounts.json` or `profiles.json`. Run the import only with `--dry-run` on this machine.
- Don't edit `apps/**`, `src/**`, `mcp/**` or `sdk/src/agent-configuration.ts`. In `sdk/`, edit only the two seed launch-profile files.
- Don't run `pnpm install`, `pnpm add` or anything that rewrites `node_modules`. `node_modules` here are links to the main checkout with `@876/projects` pointing at this worktree's `sdk`. Run vitest and tsc as `PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false`.
- Typecheck once, at the end, with `NODE_OPTIONS=--max-old-space-size=3072 node node_modules/typescript/bin/tsc --noEmit -p .` from `cli/`, judged by exit code. Don't call `eight76 heavy`; the box is short of memory and a queued check never returns.
- Vitest by path with `--maxWorkers=1`, from `cli/`: `launch-target`, `import-profiles`, `delegations`, `preflight`, `offline-launch`, `accounts`, `run-command`.
- Some daemon tests already fail on `origin/main` for unrelated reasons (eligibility, fleet-board, engine cancellation, `fleet-acceptance.*`, `incident-replay`, one in delegations). List the failures you see and say which are those.
- Pre-launch: no compatibility aliases, re-exports or version fields.
- Don't commit, push, switch branches, stash or reset.

## Verification

The `tsc` exit code, each vitest command with its counts, the dry-run import output against the real home, and the resolution table from Brief 05's Deliverables with real results this time.

## Deliverables

Update `plans/native-ai-catalog-delivery/reports/05-launch-targets.md` (Summary, Changes, Changed files, Verification, Deviations, Known limitations). Keep what the first pass wrote that is still true.
