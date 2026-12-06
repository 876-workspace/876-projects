# Move the delegation tests from profiles to installs

Issue: PROJ-359 · Plan: Native AI catalog, Phase 5 (continuation, part 2b) · Worker: Codex `gpt-6.1-terra` high

## Objective

`delegations.ts` now resolves launches through `resolveLaunchWithSdk` (Brief 05b, done). 37 tests in `cli/src/daemon/delegations.test.ts` still write `profiles.json` through `writeProfilesConfig` and expect profile labels. Make them write install entries to `accounts.json` instead and assert the new labels. Nothing else changes.

## Where you work

`/root/wt/native-ai-catalog`, branch `feat/native-ai-catalog`. Edit only `cli/src/daemon/delegations.test.ts` and the report file named below. Do not touch `delegations.ts`, `launch-target.ts` or any other worker's files. Other workers edit `apps/api`, `sdk` and `src` in the same tree; leave them alone.

## Current code

- 14 call sites of `await writeProfilesConfig({ homeDir: home } as HostEnvironment, { profiles: { <name>: { harness, model, account, ... } } })` (lines ~419, 781, 965, 1118, 1200, 1243, 1293, 1323, 1446, 1545, 1626, 1698, 1787).
- `resolveLaunchWithSdk` ignores profile names. A label is `<instanceId>·<model>[·<effort>]`. One model on one install gives one route; two installs of one model give two candidates in the order `resolveLaunchTarget` ranks them.
- `import-profiles.ts` already converts a profiles config to account install entries; read its exports first and reuse them in one test helper.

## Requirements

1. Add one helper in the test file, `writeInstalls(home, profiles)`, that converts a profile map into `accounts.json` install entries through `import-profiles.ts` (or `writeAccountsConfig` directly) and call it at each of the 14 sites in place of `writeProfilesConfig`.
2. Where a test launched with a profile name (`--profile fast`) change the launch target to `{ model, account }` for the same route. Where a test expected a fallback to a second profile with a different model, express it as two installs of the same model on two accounts, or drop the cross-model fallback and say so in the report. Do not delete a test, and do not weaken an assertion about behaviour that is unchanged (access, sandbox, env, args, runtime limits, memory).
3. Labels in assertions become `<instanceId>·<model>`. Where a test asserted the unknown-profile refusal, assert instead that an unknown model launches with a warning.
4. Run from `cli/` with `env -u PROJECTS_DAEMON_DIR PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false pnpm exec vitest run src/daemon/delegations.test.ts --maxWorkers=1`. The known baseline failure is the trusted access warning assertion (1 test); everything else must pass.

## Chunking

Work in three passes and run the file after each: sites 1 to 5, sites 6 to 10, sites 11 to 14. Do not stop before all 14 are converted.

## Deliverables

Append a section "Delegation tests" to `plans/native-ai-catalog-delivery/reports/05-launch-targets.md`: test counts before and after, the tests whose launch target you changed and why, and any test you could not keep.
