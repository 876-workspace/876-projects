# Reduce the catalog seed to harness data and remove the code catalog

Issue: PROJ-358 · Plan: Native AI catalog, Phase 4 · Worker: Gemini `gemini-4-neon` high on agy3

## Objective

Models, developers' model lists and providers now come from models.dev (Phase 2). This phase does four things:

1. Deletes the hand-written model seed.
2. Keeps only what models.dev doesn't hold: harnesses, harness-model bindings, harness aliases, routes, failure messages, and the organizations and providers that harnesses and routes need.
3. Brings the harness-model bindings up to date for the harnesses the fleet uses.
4. Deletes the second hard-coded catalog in `sdk/src/delivery-catalog.ts` and moves its readers to the database catalog.

## Where you work

Only in `/root/wt/native-ai-catalog` (branch `feat/native-ai-catalog`, Phases 1 and 2 committed). Read `D01`, `D06` and `D08` in `plans/native-ai-catalog/decisions/`. Another worker may run Phase 3 (`apps/api/src/modules/ai-catalog/ai-catalog.{resolver,attribution,reconciliation,observation-repository}.ts`, `sources/openrouter*`) or Phase 7 (`apps/api/src/modules/delivery/delivery.usage.ts`). Don't edit those files. If you must change a line in `ai-catalog.attribution.ts` to remove `findDeliveryRoute`, change only that import and its one use.

## Step-by-step

Do the steps in order. After each step, run that step's check before moving on. Write what you did per step in the report as you go, so a partial report is useful if your quota runs out.

### Step 1. Delete the model seed

- Delete `sdk/src/ai-catalog/seed/models/` (all 15 files, including `_shared.ts`).
- In `sdk/src/ai-catalog/seed/index.ts`:
  - remove `SEED_MODELS` and its imports;
  - change `validateSeedCatalog()` so it no longer builds or validates models;
  - change `deriveHarnessAliases()` so it derives aliases from harness bindings only (read the function first; it currently uses models).
- In `sdk/src/ai-catalog/seed/types.ts`, delete the seed model types that nothing uses any more. Keep `SeedHarnessModelInput`.
- Check: `pnpm --filter @876/projects typecheck`. Fix every import of `SEED_MODELS` or the model files (`grep -rn "SEED_MODELS\|seed/models" sdk apps cli mcp src`).

### Step 2. Organizations and providers the seed still owns

- `sdk/src/ai-catalog/seed/organizations.ts` (35 organizations) and `providers.ts` (16): keep only entries that a harness (`organizationKey`, `providerKey`) or a route (`gatewayProviderKey`) references. Delete the rest.
- models.dev creates the labs and providers with higher priority (D06), so a kept entry that models.dev also has is harmless. A seed entry must never be the only source for a model developer.
- Check: `npx vitest run sdk/src/ai-catalog/seed --maxWorkers=1`.

### Step 3. Seed order and missing models

- `AiHarnessModel.modelKey` is a foreign key to `AiModel.key`. Bindings can only be written after the models exist.
- In `apps/api/src/modules/ai-catalog/ai-catalog.seed.ts` (`syncBootstrapAiCatalog`):
  - remove the model, model-organization and model external-ref writes;
  - before writing each harness binding or harness alias, check that its model exists (`findModelRow`). If it doesn't, skip it and count it in a new summary field `bindingsWaitingForModel`, with the first 20 keys in the run's `errorSummary`.
- In `apps/api/src/scripts/sync-ai-catalog.ts`, `--source=all` runs `models-dev`, then `openrouter` (once Phase 3 has added it; if Phase 3 isn't committed yet, leave a clear TODO-free branch that runs only the sources that exist), then `seed`. The seed comes last so its bindings find their models.
- In the root `package.json`, `db:seed:deployment` becomes `pnpm generate && pnpm ai-catalog:sync --source=all --apply && pnpm guidance:seed`. `ai-catalog:seed` remains as a script for running the seed alone.
- Check: `npx vitest run apps/api/src/modules/ai-catalog/__tests__/ai-catalog.seed.test.ts --maxWorkers=1`. Update the test for the removed model writes and add one for a skipped binding.

### Step 4. Offline validation against the snapshot

- Phase 2 committed `apps/api/src/modules/ai-catalog/sources/models-dev.snapshot.json.gz`.
- Add a test in `apps/api/src/modules/ai-catalog/__tests__/seed-bindings.test.ts`: it loads the snapshot (gunzip and parse) and asserts that every `modelKey` in `SEED_HARNESS_MODELS` is a bare model key in the snapshot (canonical IDs with the lab prefix removed, per D03). A failure message lists the unknown keys.
- Check: run that test. It will fail until Step 5 fixes the bindings.

### Step 5. Refresh the harness bindings

`sdk/src/ai-catalog/seed/harness-models.ts` (22 bindings, last verified 2026-10-11) still names old models such as `gemini-3.8-flash` and `gemini-3.1-pro`.

- Keep each binding's shape: `harnessKey`, `modelKey`, `routeKey`, `rawModelIdentifier`, `sourceKey`, `lastVerifiedAt`, `optionDescriptors`.
- For `claude-code`, `codex-cli`, `antigravity` and `opencode`, list what each harness exposes now, using read-only commands only:
  - `agy models`;
  - `codex --help` and the model list in `~/.codex/config.toml` if present (read it, don't change it);
  - `claude --help`;
  - `opencode models`.
  - Run `HOME=/root/agy3-home agy models` if plain `agy models` asks for a login.
  - Never start a session or send a prompt.
- Replace stale bindings with current ones. Each binding's `modelKey` must exist in the snapshot. Set `lastVerifiedAt` to today and `sourceKey` to the harness's organization key, as the existing entries do.
- Antigravity (D08):
  - For each Gemini model it lists with effort suffixes (`gemini-4-neon-low`, `-medium`, `-high`, `-xhigh`; the same for `gemini-4-hydrogen` and `gemini-4-argon`, and any Claude models it lists with suffixes such as `claude-sonnet-5-5-medium`), add one binding per suffixed identifier:
    - `harnessKey: 'antigravity'`, `modelKey: 'gemini-4-neon'`, `rawModelIdentifier: 'gemini-4-neon-high'`;
    - `impliedOptions: { effort: 'high' }`;
    - `optionDescriptors: []`, because the effort is fixed by the identifier.
  - Add `impliedOptions` to `SeedHarnessModelInput` (optional, `Record<string, string>`) and write it through `upsertHarnessModelBinding` (add the parameter; the column exists from Phase 1).
  - Set `effortInModelId: true` on the `antigravity` harness in `sdk/src/ai-catalog/seed/harnesses/first-party.ts` (add the optional field to the seed harness type), and write it through `upsertHarnessByKey`.
  - Record exactly what `agy models` printed in your report.
- Check: the Step 4 test passes.

### Step 6. Delete `sdk/src/delivery-catalog.ts`

It exports `DELIVERY_PROVIDERS`, `DELIVERY_HARNESSES`, `DELIVERY_MODELS`, `DELIVERY_ROUTES`, `DELIVERY_HARNESS_ROUTES`, `DELIVERY_MODULE_KEY`, `DELIVERY_MODULE_DEFINITION`, `isKnownDeliveryIcon`, `fallbackInitials`, the `findDelivery*` helpers, `listDeliveryHarnessRoutes`, `isDeliveryRouteForHarness` and `resolveDeliveryModelIconKey`.

- **Not catalog data.** `DELIVERY_MODULE_KEY` and `DELIVERY_MODULE_DEFINITION` are module registration. `fallbackInitials` and `isKnownDeliveryIcon` are display helpers. Move each to the module that already owns that concern:
  - the module definition goes next to the other module definitions (grep `MODULE_DEFINITION` in `sdk/src`);
  - the display helpers go to `sdk/src/shared/ai-branding/` (which already has `identity.ts`).
  - Update their importers.
- **Catalog data readers.** Move each one to the database catalog:
  - `apps/api/src/modules/ai-catalog/ai-catalog.attribution.ts`: `findDeliveryRoute(routeKey)?.gatewayProviderKey` becomes nothing. The function already reads `repository.findRoute(routeKey)` right after; start `gatewayProviderKey` as `null`.
  - `apps/api/src/modules/ai-catalog/ai-catalog.service.ts`: replace its use with repository reads.
  - `apps/api/src/modules/delivery/delivery.execution-service.ts`, `apps/api/src/modules/reports/executors/usage-rows.ts` and `apps/api/src/scripts/backfill-execution-reports.ts`: read the catalog through the ai-catalog module's exported functions (`apps/api/src/modules/ai-catalog/index.ts`). Never import its repository directly from another module; add an exported service function if one is missing.
  - Web: `src/features/delivery/lib/execution-attribution.ts`, `src/features/delivery/components/report-library-filters.tsx` and `src/app/(app)/settings/delivery/_components/delivery-catalog.tsx` (with its test). These must read catalog lists from the API through the SDK delivery resource (`sdk/src/resources/delivery.ts`, the `ai-catalog/models`, `harnesses`, `providers` and `routes` methods), loaded server-side in the page and passed down. Follow how other settings pages load data (look at `src/app/(app)/settings/delivery/page.tsx`).
  - If the settings catalog card only duplicates `/runs/ai-catalog`, delete it and link to `/runs/ai-catalog` instead. Phase 10 rebuilds those pages.
- Delete `sdk/src/delivery-catalog.ts` and `sdk/src/delivery-catalog.test.ts`, the `./delivery-catalog` entry in `sdk/package.json` exports and in `sdk/public-exports.json`, and any build entry listing it (grep `delivery-catalog` in `sdk/` config files).
- Check: `pnpm --filter @876/projects typecheck`, `pnpm --filter @876/projects-api typecheck`, web `tsc`.

## Constraints

- Before any command, set `PROJECTS_DATABASE_URL` and `PROJECTS_DIRECT_DATABASE_URL` to `postgresql://invalid:invalid@127.0.0.1:9/none`. Never connect to a real database. Don't run `*-db` or integration test configs.
- No Prisma schema changes and no migrations.
- Read-only harness commands only (Step 5). Never edit files under `/root/.codex`, `/root/.gemini`, `/root/agy*-home`, `/root/.claude*` or `~/.876`.
- Don't edit `cli/**` except for type fixes forced by removed seed exports (`cli/src/cli.ts` imports `HARNESS_LAUNCH_PROFILES`, which stays). Don't edit `mcp/**` except the same kind of fixes.
- Pre-launch: no compatibility aliases, re-exports or version fields. Delete; don't deprecate.
- Heavy commands only through `eight76 heavy --class check -- <command>`; vitest by path with `--maxWorkers=1`.
- Don't commit, push, switch branches, stash or reset.

## Out of scope

Resolver changes (Phase 3), launch changes (Phase 5), plans seed (Phase 8), catalog pages (Phase 10).

## Verification

Run and report each with its real output:

- `pnpm --filter @876/projects typecheck`
- `pnpm --filter @876/projects-api typecheck`
- `pnpm --dir cli typecheck`
- `pnpm --dir mcp typecheck`
- `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit -p tsconfig.json`
- `npx vitest run sdk/src/ai-catalog apps/api/src/modules/ai-catalog/__tests__/ai-catalog.seed.test.ts apps/api/src/modules/ai-catalog/__tests__/seed-bindings.test.ts --maxWorkers=1`
- `npx vitest run "src/app/(app)/settings/delivery" src/features/delivery/lib --maxWorkers=1`
- `grep -rn "delivery-catalog\|SEED_MODELS" sdk/src apps/api/src cli/src mcp/src src` (expected: nothing except unrelated `delivery-catalog-quote` idempotency keys in `delivery-library`)

## Deliverables

Write `plans/native-ai-catalog/reports/04-harness-only-seed.md`: Summary, one section per step (what changed and the check result), Changed files, the harness model lists you read (verbatim), Verification table, Deviations, Known limitations.
