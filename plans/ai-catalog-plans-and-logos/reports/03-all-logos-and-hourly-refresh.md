# Bundle all catalog logos and refresh plans hourly

- Brief: `03-all-logos-and-hourly-refresh` (`impbrf_01a24e7482e7769c93b140c406c9770f`)
- Issue: `PROJ-695`
- Execution: `agex_01a24e7cc54e76dcb5abd71ee34897a4`
- Status: Completed

## Summary

Completed phase 3 of the AI catalog plans and logos delivery:

1. **Restored Cursor and OpenRouter seed plans**: Restored `cursor-pro`, `cursor-ultra`, and `openrouter-credits` in `sdk/src/ai-catalog/seed/plans.ts` verbatim from `origin/main`, keeping the three OpenCode Go entries (`opencode-go`, `opencode-go-plus`, `opencode-go-teams`) for 15 total shared plans across 7 providers (`anthropic`, `openai`, `google`, `github-copilot`, `cursor`, `openrouter`, `opencode`). Updated `sdk/src/ai-catalog/seed/seed.test.ts`.
2. **Bundled all available catalog logos**: Generated a catalogue JSON covering all 91 labs (`organizations`) and 388 canonical-key providers (`providers` union `labs`) from `apps/api/src/modules/ai-catalog/sources/models-dev.snapshot.json.gz`, and ran `pnpm ai-icons:sync --catalogue-json <file> --apply`. No existing assets were modified or replaced, `https://models.dev/logos/default.svg` placeholders were skipped, and every added SVG passed sanitization and manifest regeneration (`409` total bundled assets).
3. **Wired hourly shared plan refresh and logo backfill in internal sync route**: Updated `apps/api/src/modules/ai-catalog/ai-catalog.internal-routes.ts` so `GET /internal/ai-catalog/sync` runs `applySeedPlans({ apply: true })` and `backfillCatalogLogos({ apply: true })` after the models.dev and OpenRouter syncs inside the same `AI_CATALOG_SYNC_ADVISORY_LOCK_KEY` advisory lock. Each step is isolated via `runIsolatedStep` so a failure in either returns `{ status: 'failed', summary: null, error }` in the response without discarding sync results or skipping the other step. Added route tests in `apps/api/src/modules/ai-catalog/__tests__/ai-catalog.internal-routes.test.ts`.
4. **Verified newly available keys backfill (including `models-dev` records)**: Confirmed `backfillCatalogLogos` and `ai-catalog.repository.ts` (`nonManualSourceFilter`) already include `sourceKey: 'models-dev'` (and all non-manual sources) and resolve against the live `AI_BRAND_MANIFEST` for any key bundled after a record was saved. Added an explicit unit test in `apps/api/src/modules/ai-catalog/__tests__/ai-catalog.logo-backfill.test.ts` covering `models-dev` organizations, providers (using newly bundled `providers/302ai`), and models.

## Changed files

- `sdk/src/ai-catalog/seed/plans.ts` — Restored `cursor-pro`, `cursor-ultra`, and `openrouter-credits` verbatim from `origin/main` alongside the OpenCode Go plans.
- `sdk/src/ai-catalog/seed/seed.test.ts` — Updated expected plan count (15), plan keys, and provider set (7 providers).
- `src/ai/branding/assets/providers/*.svg` — Added 292 new sanitized provider SVGs (0 existing assets modified).
- `src/ai/branding/assets/sources.json` — Added provenance metadata for the 292 newly bundled provider logos.
- `sdk/src/shared/ai-branding/manifest.ts` — Regenerated manifest (`409` total bundled assets).
- `apps/api/src/modules/ai-catalog/ai-catalog.internal-routes.ts` — Wired `applySeedPlans({ apply: true })` and `backfillCatalogLogos({ apply: true })` inside the advisory lock with isolated error reporting (`plans` and `logos` fields on the response).
- `apps/api/src/modules/ai-catalog/__tests__/ai-catalog.internal-routes.test.ts` — Updated existing route tests and added tests for execution order, `plans` failure isolation, `logos` failure isolation, and lock-held skip behavior.
- `apps/api/src/modules/ai-catalog/__tests__/ai-catalog.logo-backfill.test.ts` — Added test verifying `backfillCatalogLogos` sets newly bundled keys on `sourceKey: 'models-dev'` organizations, providers (`302ai`), and models.
- `plans/ai-catalog-plans-and-logos/reports/03-all-logos-and-hourly-refresh.md` — This report.

## Logo count and bytes

- **Assets added**: **292** new SVG files (all under `src/ai/branding/assets/providers/`; 0 existing assets replaced; 0 new `organizations/` assets resolved because the remaining 50 unbundled labs had no published logo across `models.dev/logos/labs/`, Lobe Icons, or Simple Icons).
- **Bytes added**: **703,537 bytes** (**687.0 KB** / **0.671 MB**), well under the 3 MB limit.
- **By upstream source**: `models-dev`: 275, `lobe-icons`: 14, `simple-icons`: 3.
- **Unresolved keys**: 105 canonical keys (50 organizations, 55 providers) had no published non-placeholder valid SVG across the configured upstreams, plus 1 non-canonical provider key (`wafer.ai`) skipped because `generate-manifest.mjs` enforces `/^[a-z0-9]+(-[a-z0-9]+)*$/`.
- **Total bundled manifest assets after sync**: 409 (41 organizations, 336 providers, 2 models, 30 harnesses).

## Verification results

| Command | Result | Status |
| --- | --- | --- |
| `pnpm ai-icons:audit` | Passed (exit 0; 0 warnings, 0 errors; manifest fresh, all 409 SVGs sanitized) | Observed |
| `node src/ai/branding/scripts/generate-manifest.mjs --check` | Passed (exit 0; `[ai-branding] manifest current (409 assets)`) | Observed |
| `pnpm --filter @876/projects exec vitest run src/ai-catalog/seed --maxWorkers=1` | Passed (2 test files, 25 tests) | Observed |
| `pnpm --filter @876/projects exec vitest run --config vitest.shared.config.ts src/shared/ai-branding --maxWorkers=1` | Passed (6 test files, 52 tests) | Observed |
| `cd apps/api && PROJECTS_DATABASE_URL=postgresql://invalid:invalid@127.0.0.1:9/none PROJECTS_DIRECT_DATABASE_URL=postgresql://invalid:invalid@127.0.0.1:9/none npx vitest run --config vitest.config.ts src/modules/ai-catalog/__tests__/ai-catalog.internal-routes.test.ts src/modules/ai-catalog/__tests__/ai-catalog.logo-backfill.test.ts --maxWorkers=1` | Passed (2 test files, 10 tests) | Observed |
| `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/projects typecheck` | Passed (exit 0) | Observed |
| `cd apps/api && npx eslint --config eslint.config.mjs src/modules/ai-catalog/ai-catalog.internal-routes.ts src/modules/ai-catalog/__tests__/ai-catalog.internal-routes.test.ts src/modules/ai-catalog/__tests__/ai-catalog.logo-backfill.test.ts` | Passed (exit 0, 0 errors/warnings) | Observed |
| `npx prettier --check sdk/src/ai-catalog/seed/plans.ts sdk/src/ai-catalog/seed/seed.test.ts apps/api/src/modules/ai-catalog/ai-catalog.internal-routes.ts apps/api/src/modules/ai-catalog/__tests__/ai-catalog.internal-routes.test.ts apps/api/src/modules/ai-catalog/__tests__/ai-catalog.logo-backfill.test.ts` | Passed (exit 0) | Observed |

## Known limitations

- `wafer.ai` in `models-dev.snapshot.json.gz` contains a dot (`.`), which does not match the canonical branding key pattern `/^[a-z0-9]+(-[a-z0-9]+)*$/` enforced by `sync.mjs` and `generate-manifest.mjs`, so it was excluded from icon bundling.
- 50 labs and 55 providers had no published non-placeholder SVG across `models.dev`, Lobe Icons 1.95.1, and Simple Icons 16.35.0; they continue to fall back to initials (5 of those labs — `meragpt`, `sarvam`, `thinkingmachines`, `unbiased`, `vivgrid` — have provider logos under `providers/<key>.svg` but no lab logo at `models.dev/logos/labs/<key>.svg`).
- `docs.check` returned `You may not check docs: project is outside the authorized scope` under the delegated worker credential (`projects_context` predicted no docs requirements for these paths).
- `pnpm --filter @876/projects-api generate` was run locally (no database connection) so vitest in `apps/api` could import the gitignored generated Prisma client (`src/db/generated/prisma/client.js`).
- `public/providers/*.svg` are synced at web build/dev time via `pnpm brand-assets` (`src/ai/branding/scripts/sync-public.mjs`) and were not written directly into `public/`.
