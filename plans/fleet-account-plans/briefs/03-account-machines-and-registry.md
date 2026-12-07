# Derive account machines from installs and complete each machine's registry

Issue: PROJ-702, PROJ-703 · Plan: Fleet account plans, machines and installed tools, Phase 3 · Worker: Gemini Neon high

## Objective

An account lists only the machines where it is signed in (D02); each daemon registers every signed-in config folder it holds; two labels for one account are flagged.

Where you work: main checkout `/root/projects/876-projects`, branch `fix/ai-catalogue-current-data`. The tree is shared with other workers: never run `git checkout/switch/stash/reset/clean/commit`, and change only the files this Brief names (plus their tests). Read `plans/fleet-account-plans/plan.md` and its decisions first.

## Current code

- `apps/api/src/modules/delivery/delivery.quota-windows.ts:314-323`: `machines` falls back to `windows[].observedOnMachineId`.
- Fleet installs output lacks `configLocation` in some paths (hz-main CLI showed `None`): find where `installs` is built in `delivery.quota-windows.ts`/`delivery.machine-service.ts`.
- `cli/src/daemon/accounts.ts:652` `detectAccounts` and `:845-960` merge: foxy-boxy has `/root/.claude-account3` signed in but its registry (`~/.876/accounts.json`) has no claude3. Find why detection skips config dirs not listed in accounts.json (likely only known dirs are scanned): scan `~/.claude`, `~/.claude-account*`, `~/.codex`, `~/*-home/.gemini` and `~/.gemini` for each harness.

## Target

1. `machines` = sorted unique `instances[].machineId`; no window fallback. Account with no instances: `machines: []`.
2. Every install in fleet output has `machineId`, `harnessKey`, `configLocation`.
3. `detectAccounts` proposes an instance for every signed-in config folder found by the scan above (signed in = Claude `.claude.json` has `oauthAccount.accountUuid`; agy has `antigravity-cli/antigravity-oauth-token` present (existence only, never read); Codex `auth.json` present (existence only)). `eight76 accounts detect --apply` (or the daemon's periodic sync, whichever exists) adds missing instances to the local registry, keyed to the account with the same `accountRef`.
4. Duplicate labels: when two local accounts resolve to the same `accountRef`, keep one account with both instances and log one line `accounts: <a> and <b> are the same account`; fleet output marks it `duplicateLabels: [...]`.

## Tests

quota-windows test: account with instances on one machine and a window observed on another lists one machine. detectAccounts test with a temp home holding `.claude-account3/.claude.json` not in the registry → proposal created. Duplicate-label test.

## Done when

`pnpm vitest run apps/api/src/modules/delivery` and `cd cli && pnpm vitest run src/daemon` pass.

## Also fix (found in review of Phase 2)

`apps/api/src/modules/delivery/delivery.account-plan.ts` `PLAN_KEY_BY_PROVIDER_LABEL.google`: `ultra` maps to `google-ai-ultra`, which no longer exists. The seed now has `google-ai-pro`, `google-ai-plus`, `google-ai-ultra-5x`, `google-ai-ultra-20x`. Map `ultra` → `google-ai-ultra-5x` and `plus` → `google-ai-plus`, and add a test that every key in the table exists in `SEED_PLANS` (import from `@876/projects` seed).
