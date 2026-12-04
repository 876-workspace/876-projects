# Short delegate command, continued after quota stop

Issue: PROJ-285. Decisions: D01, D02. Continues Brief 01, which you must read in full first.
Repository: /root/wt/delegation-service (branch feat/delegation-service-defaults). Edit only there. Do not commit.
Read `AGENTS.md` and `cli/README.md` first. Never read token files.

## Why this Brief exists
The Brief 01 worker (Codex, execution agex_01a23d4b90e17667874915d163516cea) stopped at 19:13 UTC on 2026-12-03 when its quota ran out. Its partial report is agexrpt_01a23d53a4cd74dca84ccdfe4dd0df80. Its edits are uncommitted in the worktree, mixed with the Phase 3 worker's edits (account files, see Brief 09). Don't redo Brief 01 from scratch and don't revert other files.

## Already done (verify, don't repeat)
- `fullAccessFlags` on `HarnessLaunchProfile` and filled in `sdk/src/ai-catalog/seed/harnesses/launch-profiles.ts`.
- `cli/src/harnesses/command.ts`: full access built from the catalog field (check `TRUSTED_ACCESS_FLAGS` is gone and no `ACCESS_MODE_UNSUPPORTED` remains for harnesses with a flag).
- `cli/src/cli.ts` `parseDelegateArgs`: positional harness via `launchHarnessId(args[0])`, `--account`, new `DELEGATE_USAGE`.
- Edits in `delegations.ts`, `offline-launch.ts`, `preflight.ts`, `profiles.ts`, `run-command.ts`, `harness.ts`, `harnesses/shared.ts` (+ new `shared.test.ts`), `native-worker-command.ts`.

## Steps
1. `git diff -- cli/src/cli.ts cli/src/daemon/{delegations,offline-launch,preflight,profiles,run-command}.ts cli/src/harness.ts cli/src/harnesses cli/src/native-worker-command.ts sdk/src/ai-catalog` and compare against every item in Brief 01's Target shape. List each item as done, partial or missing in your report.
2. Finish what is missing. Expected gaps, check each: requested effort wins over a matched profile's effort in both `delegations.ts` and `native-worker-command.ts`; `resolveLaunchProfile` matches install by harness and `--account` and never ignores effort; Windows binary resolution with `PATHEXT` (`.cmd`, `.exe`) in `harnesses/shared.ts`; the warning for a harness with no full-access flag; tests for each.
3. Run `pnpm --filter @876/projects-cli test -- profiles command shared delegate-cli preflight` and `pnpm --dir cli typecheck` and `pnpm --dir sdk typecheck`. Fix failures in files you own.

## Don't touch
Account and quota files owned by Brief 09: `cli/src/daemon/accounts*.ts`, `apps/api/src/modules/delivery/*`, `sdk/src/machines.ts`, `sdk/src/resources/machines.ts`, `sdk/src/fleet-digest.ts`, `src/app/api/delivery/fleet/route.ts`. Also `src/design-system/theme/tokens.css` (orchestrator edit).
