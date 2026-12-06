# Finish removing launch profiles

Issue: PROJ-360 · Plan: Native AI catalog, Phase 6 (continuation) · Worker: Gemini Neon high

## Objective

A worker started Phase 6 and stopped. Its edits are in the working tree, uncommitted (about 80 files; the migration `apps/api/prisma/migrations/20261206030000_remove_launch_profiles/` and `cli/src/daemon/route-suspension.ts` are new). Finish the phase described in Brief `06-profiles-removed.md`. Read that Brief first; its Requirements, Constraints and Verification still apply. Don't redo finished work: grep, then fix only what is left.

## Where you work

Only in `/root/wt/native-ai-catalog` (branch `feat/native-ai-catalog`). Don't commit, push, switch branches, stash or reset. Another worker may edit `src/features/ai-catalog` and `apps/api/src/modules/ai-catalog`; leave them alone.

## What is left (verified 2026-12-06)

Run `git grep -nE 'profilesByRole|rawProfile|LaunchProfileEntry|--profile|profiles\.js' -- cli mcp sdk apps/api/src src` and work through the hits in this order, running the scoped tests named below after each pass.

1. **CLI profile module and commands.**
   - `cli/src/daemon/profiles.ts` still exists (about 700 lines, with `LaunchProfileEntry`, `readProfilesConfig`, `resolveLaunchProfile`, `profilesByRole`). Move nothing that `launch-target.ts` or `route-suspension.ts` already holds. Delete the file and its tests once no import remains.
   - `cli/src/cli.ts`: delete the `profiles` command group (around lines 640 to 760), the `--profile` option (line ~1064), the `LaunchProfileEntry` import and use (lines 55, 733, 1498), and the `profiles` usage lines (line ~895).
   - `cli/src/integration/doctor.ts` line 38 reads `readProfilesConfig`: read installs from `accounts.json` instead. It reports each install with harness, account and config directory, and warns when the config directory doesn't exist.
2. **Routing command.** `cli/src/operator/routing.ts` lines 16 and 77 to 102: replace `--profiles-by-role` with a repeatable `--route <role>=<model>[:<effort>][@<harness>]` (order is preference order) and print `routes by role`. The SDK schema `routesByRole` already exists; match it.
3. **Leftover profile names in other files.** `cli/src/guard/signatures.ts` lines 337 and 359 list `--profile` as a flag to block: keep them only if the guard needs to reject it; otherwise remove. `cli/src/native-worker-command.ts:67` already says `--profile is no longer used`: keep it.
4. **Readme strings.** `cli/README.md` lines 125 to 195 still document `--profile`, `eight76 profiles` and `~/.876/profiles.json`. Rewrite them to `--harness`, `--model`, `--effort`, `--account` and `accounts.json` installs.
5. **Seed file name.** `sdk/src/ai-catalog/seed/harnesses/launch-profiles.ts` is catalog seed data about harness launch flags, not profiles. Leave it. Its `--profile` entry (line 146) is the Codex CLI flag `--profile`; leave it too.
6. **Tests.** Fix every test that failed because of the removals. Add the three tests Brief 06 names (routing schema accepts `routesByRole` and rejects `profilesByRole`; `--route` parsing; `delegate --profile x` fails as an unknown option).

## Constraints

Same as Brief 06. Set `PROJECTS_DATABASE_URL` and `PROJECTS_DIRECT_DATABASE_URL` to `postgresql://invalid:invalid@127.0.0.1:9/none` before any command. Never apply the migration. Don't run `*-db` or integration configs. **Run no typecheck** (`tsc`, `pnpm typecheck`): a typecheck killed an earlier worker for lack of memory, and the orchestrator runs one at the end. Run vitest by path with `--maxWorkers=1`, from the package directory, as `env -u PROJECTS_DAEMON_DIR PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false pnpm exec vitest run <files> --maxWorkers=1`.

## Verification

Scoped tests only: `cli/src/daemon`, `cli/src/operator`, `cli/src/integration`, `mcp/src/delegation-tools*`, `sdk/src/delegations*`, `apps/api/src/modules/agent-configuration`. Then the grep from Brief 06 (expected: nothing outside `plans/` and old migrations).

## Deliverables

Write `plans/native-ai-catalog/reports/06-profiles-removed.md` as Brief 06 describes, with a "Left over" section. If your quota runs out, write a partial report first, listing the files finished and the files left.
