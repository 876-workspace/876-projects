# Runbook: Native AI catalog

Worktree `/root/wt/native-ai-catalog`, branch `feat/native-ai-catalog`, from `origin/main` `bd3dfa2ce` in `raheemja/876-projects`. `node_modules` are symlinked from `/root/projects/876-projects` for root, `apps/api`, `sdk`, `mcp` and `cli`. If a worker reports `projects/workspace-not-installed`, re-create the missing symlink.

This plan was written by one orchestrator on 2026-12-06 and handed to another to run. Read `plan.md`, every Decision and every Brief in full before the first launch.

## Status

| Phase | Issue | Brief | Worker (D16) | Starts after | Status |
| --- | --- | --- | --- | --- | --- |
| 1 Catalog schema for model families, harness options and price rules | PROJ-355 | 01 | Codex `gpt-6.1-terra` high | none | Not started |
| 2 Hourly catalog sync from models.dev with a bundled snapshot | PROJ-356 | 02 | Codex `gpt-6.1-terra` high | 1 | Not started |
| 8 Shared and organization-private AI plans | PROJ-368 | 08 | Sonnet high on claude2 | 1 (parallel with 2) | Not started |
| 3 Automatic observation matching, OpenRouter source and efforts inside model names | PROJ-357 | 03 | Sonnet high on claude2 | 2 | Not started |
| 4 Harness-only catalog seed and removal of the code catalog | PROJ-358 | 04 | Neon high on agy3 | 2 (parallel with 3) | Not started |
| 7 List prices from models.dev and API-equivalent cost | PROJ-361 | 07 | Codex `gpt-6.1-terra` high | 2 (parallel with 3 or 4) | Not started |
| 11 Developer and provider brand icons from models.dev | PROJ-364 | 11 | Neon high on agy3 | 2 | Not started |
| 9 Catalog search in the API, SDK, MCP and CLI | PROJ-362 | 09 | Neon high on agy2 | 3 | Not started |
| 5 Launch targets resolved from accounts, model and effort | PROJ-359 | 05 | Codex `gpt-6.1-terra` high | 3, 4 | Not started |
| 6 Launch profiles removed from the CLI, MCP and routing policy | PROJ-360 | 06 | Sonnet high on claude3 | 5 | Not started |
| 10 Catalog pages, model picker and model hover card | PROJ-363 | 10 | Sonnet high on claude2 | 4, 7, 9, 11 | Not started |
| 12 AI reports by family tree, effort and API-equivalent cost | PROJ-365 | 12 | Neon xhigh on agy2 | 7, 9 | Not started |
| 13 Catalog administration | PROJ-366 | 13 | Sonnet high on claude3 | 3, 9, 10 | Not started |
| 14 AI catalog documentation | PROJ-367 | 14 | Neon high on agy3, or Hydrogen on agy or agy4 | all code phases | Not started |
| 15 Harness logos on live view cards | PROJ-373 | 15 | Neon high on agy2 or agy3, or Sonnet high on claude2 | 14 (launch last) | Not started |

Rows are in a suggested launch order.

**Safe pairs** (disjoint files): 2 with 8; 3 with 4; 3 with 7; 4 with 7; 11 with any API-only phase; 9 with 5; 12 with 6.

**Never pair** 5 with 6, or 10 with 13.

## Brief IDs

Use these with `eight76 delegate --brief <id>`. They come from `manifest.json` after the import of 2026-12-06.

| Brief | ID |
| --- | --- |
| 01-catalog-schema | `impbrf_01a24917034d743e802351002d731020` |
| 02-models-dev-sync | `impbrf_01a2491703e77048841facbb24ae75ee` |
| 03-matching-openrouter-and-effort-names | `impbrf_01a24917044a710fb58c3d99d1d6a2cb` |
| 04-harness-only-seed | `impbrf_01a2491704ac753eb48c1b1ab393723b` |
| 05-launch-targets | `impbrf_01a249170728710788d6ce515120e3dc` |
| 06-profiles-removed | `impbrf_01a2491707b573b7b75baad7374554e0` |
| 07-prices-and-api-equivalent-cost | `impbrf_01a24917084775f888c4d8ab8348da6c` |
| 08-shared-and-private-plans | `impbrf_01a2491708d577f0b82d282798b7b9e5` |
| 09-catalog-search | `impbrf_01a249170b4a72969e8eba4387ea21b6` |
| 10-catalog-pages-picker-hover-card | `impbrf_01a249170ba870638671b083219e4db3` |
| 11-brand-icons | `impbrf_01a249170c04759f96e5453381952a9f` |
| 12-ai-reports | `impbrf_01a249170c617413b211d758d8866b4d` |
| 13-catalog-administration | `impbrf_01a249170e67758fa26b06342cc92e50` |
| 14-documentation | `impbrf_01a249170ece759ab59539051640eabf` |

## Quota on 2026-12-06 (check `eight76 fleet status` before each launch)

- agy2 and agy3 (Neon) were exhausted, resetting about 2026-12-09 and 2026-12-10. Until then, Neon phases (4, 9, 11, 12) go to Sonnet high on claude2 or claude3. Phase 14 can run on Hydrogen on agy or agy4.
- Codex had 10% in its 5-hour window and 34% weekly. A Codex phase that runs out mid-way gets a partial report and continues on Sonnet high with a continuation Brief.
- claude2 had 32% and claude3 16%. Never use the main `claude` account and never Opus (D16).

## Checks and deploy (owner, 2026-12-06)

Full checks take about 20 minutes. Workers and the orchestrator run only scoped tests per phase. Run the full typecheck and suites once after the last code phase. Merge and deploy at the end are approved; check the release owner first, then back up, migrate, deploy once and verify.

## Each launch

1. Run `fleet-reap`, `eight76 fleet board` and `eight76 fleet status`. Don't launch into memory pressure or a full machine. At most two workers of this plan at once.
2. Launch:
   - Before Phase 6 merges: `eight76 delegate --brief <brief id> --issue <PROJ-…> --profile <profile> --cwd /root/wt/native-ai-catalog`, using the profiles named in D16.
   - After Phase 6: `eight76 delegate --brief <id> --issue <PROJ-…> --model <model> --effort <effort> --account <account> --cwd /root/wt/native-ai-catalog`.
3. Arm an exit watch for each worker and check its process and quota every few minutes (`876-worker-watch`). A `queued` result isn't a running worker; read the hold reason on the board.
4. A worker that runs out of quota writes a partial report. Continue with a continuation Brief `NNa-<slug>.md` that names what is left. Never relaunch the phase Brief.

## After each phase

1. Read the report and the full diff, never a sample.
2. Run the phase's verification commands yourself.
3. Fix problems through a corrective Brief.
4. Commit on the branch with a message naming the phase's subject (no phase numbers, no model names, no attribution trailer) and push.
5. Update this table and re-import the plan: `eight76 plans import plans/native-ai-catalog --project PROJ --issue PROJ-353 --goal "Native AI catalog"`.

## Phase-specific steps for the orchestrator

- **Phase 1:** review the migration SQL line by line (family data step, partial unique index). Don't apply it yet.
- **Phase 2:** check the committed snapshot size and that the API build includes it. Run the dry run yourself.
- **Phase 5:** after commit, run `eight76 accounts import-profiles --dry-run` on hz-main and on foxy-boxy and keep the output in the report.
- **Phase 6:** before merge, send the report's announcement to every other orchestrator (`ListAgents`, then `SendMessage`). After merge, rebuild the installed eight76 (`/root/wt/agent-tools-main`, `agent-tools:build`, as the memory note on the installed build says) and restart the daemon on both machines, so `profiles.json` is imported. Confirm `~/.876/profiles.json.migrated` exists and that a launch with `--model --effort --account` works.
- **Phase 7:** after the migrations are applied and the first sync has run, run `pnpm --filter @876/projects-api usage:recompute --since 2026-09-01 --apply` once.
- **Phase 8:** check every seeded plan's quoted vendor line in the report against the source URL.

## Before merge

1. Rebase on `origin/main` and resolve conflicts. `cli/src/daemon/*` and `sdk/src/agent-configuration.ts` are the likely ones.
2. Run `pnpm typecheck:all` and `pnpm check:database`, the API tests for `ai-catalog`, `delivery`, `reports`, `statistics` and `agent-configuration`, the CLI tests for `daemon` and `operator`, and scoped web tests for changed folders, all through `eight76 heavy`.
3. Apply the migrations: `pnpm --filter @876/projects-api db:deploy` (dev and prod share the database).
4. Run `pnpm --filter @876/projects-api ai-catalog:sync --source=all --apply`, then `usage:recompute` (Phase 7 step).
5. Check that `claude-sonnet-5-5`, `gpt-6.2-sol`, `gpt-6.1-terra`, `gemini-4-neon` and `gemini-4-hydrogen` exist with families and prices.
6. Launch one real worker with `--model gemini-4-neon --effort high` on an Antigravity account with quota. Confirm it records model `gemini-4-neon`, effort `high`, family `gemini` and an API-equivalent cost.
7. Open the PR with the plan folder included. Merge after review. Run `eight76 run finalize --run <id> --pr <url>` and close the delivered Issues.
8. At finalize, create the "Later" Issues from D13, one each, in project PROJ. Record the Bug Issue for `eight76 delegate --join` returning `SCOPE_CONFLICT`, if it isn't already open.

## Release steps (release owner only)

- Ask the other orchestrators who owns the Projects release (`ListAgents`, then `SendMessage`). Ship this with everything else merged, once.
- Hostbox: add a systemd timer that calls `GET /internal/ai-catalog/sync` hourly at minute 17, with the internal key, next to the existing timers. Confirm the first run succeeds (`AiCatalogSyncRun` row, status `succeeded`).
- Refresh the snapshot before the release (`pnpm --filter @876/projects-api ai-catalog:snapshot`) and commit it if it changed.
- After deploy, open the catalogue home, a model page and the AI delivery report in production.
