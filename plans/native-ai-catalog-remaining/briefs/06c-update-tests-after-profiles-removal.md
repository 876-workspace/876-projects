# Update the tests after profiles were removed

Issue: PROJ-360 · Plan: Native AI catalog, Phase 6 (continuation 2) · Worker: Gemini Neon high

## Objective

Source code for Phase 6 is finished in the working tree: `cli/src/daemon/profiles.ts` is deleted and `cli.ts`, `routing.ts` and the SDK, API and MCP changes are in (Briefs 06 and 06b). What is left is tests that still import the deleted module or its types, and the report. Don't redo source work.

## Where you work

Only in `/root/wt/native-ai-catalog`. Don't commit, push, stash or reset. Another agent builds Phase 13 in `apps/api/src/modules/ai-catalog`, `sdk/src/ai-catalog` and `src/features/ai-catalog`, and another builds Phase 15 in `src/`: leave them alone.

## What is left (verified 2026-12-06)

Run `git grep -nE 'profilesByRole|rawProfile|LaunchProfileEntry|profiles\.js' -- cli mcp sdk apps/api/src src` and fix every hit in a test file. The worst are `cli/src/daemon/preflight.test.ts` (13), `usage-preflight.test.ts`, `__tests__/incident-replay.integration.test.ts`, `__tests__/fleet-acceptance.usage.integration.test.ts`, `root-sandbox.test.ts`, `usage-agy-buckets.test.ts`, `run-command.test.ts`, `import-profiles.test.ts` and `sdk/src/route-health.test.ts`. Replace profile fixtures with install entries (`accounts.json` shape; see `launch-target.test.ts` for a working example). Delete a test only when it covers behaviour that no longer exists.

Leave these alone, they are not launch profiles: `sdk/src/preferences/*`, `sdk/src/shared/core/lib/errors/*` (user profile errors), `sdk/src/ai-catalog/seed/harnesses/launch-profiles.ts` (seed data) and `cli/src/daemon/import-profiles.ts` (the one-time migration).

Also: fix `cli/README.md` (it still documents `--profile` and `eight76 profiles`), and add the three tests Brief 06 names (routing schema accepts `routesByRole` and rejects `profilesByRole`; `--route` parsing; `delegate --profile x` fails as an unknown option) if they don't exist.

## Constraints

Run no typecheck (`tsc`, `pnpm typecheck`); the orchestrator runs one at the end. Set `PROJECTS_DATABASE_URL` and `PROJECTS_DIRECT_DATABASE_URL` to `postgresql://invalid:invalid@127.0.0.1:9/none`. Run vitest by file, from the package directory: `env -u PROJECTS_DAEMON_DIR PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false pnpm exec vitest run <files> --maxWorkers=1`. Work in passes of about five files and run those files after each pass. If you run out of quota, write a partial report first.

## Deliverables

`plans/native-ai-catalog/reports/06-profiles-removed.md`: Summary, Changed files, Verification table (file, tests passed, tests failed), Left over.
