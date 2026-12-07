# Set bundled logos on OpenRouter catalog records

Brief: `02-openrouter-logos` (`impbrf_01a24e7267eb74628721bc10c368b878`)
Issue: PROJ-692

## Summary

Exported `brandKey` from `models-dev.mapping.ts`, wired it into `openrouter.sync.ts` so newly created OpenRouter organizations, providers, and models receive their bundled logos (while leaving unbundled ones `null` and preserving `resolveModelLogoKey`'s model-specific logo precedence), added a non-destructive logo backfill in `ai-catalog.logo-backfill.ts` backed by repository queries in `ai-catalog.repository.ts`, wired the backfill into `sync-ai-catalog.ts` for `--source=all` and `--source=seed`, and added unit tests covering OpenRouter sync logos and backfill rules.

## Changed files

- `apps/api/src/modules/ai-catalog/sources/models-dev.mapping.ts` — Exported `brandKey`.
- `apps/api/src/modules/ai-catalog/sources/openrouter.sync.ts` — Set `logoKey: brandKey('organizations', org.key)` on new organizations, `iconKey: brandKey('providers', provider.key)` on new providers, and `iconKey: brandKey('organizations', model.developerOrgKey)` on new models.
- `apps/api/src/modules/ai-catalog/ai-catalog.repository.ts` — Added `findOrganizationsWithoutLogo`, `updateOrganizationLogoIfNull`, `findProvidersWithoutIcon`, `updateProviderIconIfNull`, `findModelsWithoutIcon`, and `updateModelIconIfNull` (all guarding `logoKey: null` / `iconKey: null` and excluding `sourceKey: 'manual'`, while including `sourceKey: null`).
- `apps/api/src/modules/ai-catalog/ai-catalog.logo-backfill.ts` — Added `backfillCatalogLogos({ apply })` to fill null `logoKey`/`iconKey` values on existing organizations, providers, and models using `brandKey`, skipping non-null values, `sourceKey: 'manual'` rows, and models without `developerOrgKey`, and writing nothing on dry run.
- `apps/api/src/scripts/sync-ai-catalog.ts` — Called `backfillCatalogLogos({ apply })` after the sources for `--source=all` and `--source=seed`, printing a one-line count summary; also fixed pre-existing unquoted `'all'`, `'models-dev'`, and `'openrouter'` string literals in `orderedSources`.
- `apps/api/src/modules/ai-catalog/__tests__/openrouter.sync.test.ts` — Added test verifying bundled OpenRouter records receive their `brandKey`, unbundled records stay `null`, and `resolveModelLogoKey` still resolves model-specific logos (`models/claude`).
- `apps/api/src/modules/ai-catalog/__tests__/ai-catalog.logo-backfill.test.ts` — Added unit tests verifying backfill fills nulls only, skips non-null/manual/unbundled/no-developer rows, and writes nothing on dry run.

## Verification results

- `cd apps/api && PROJECTS_DATABASE_URL=postgresql://invalid:invalid@127.0.0.1:9/none PROJECTS_DIRECT_DATABASE_URL=postgresql://invalid:invalid@127.0.0.1:9/none npx vitest run --config vitest.config.ts src/modules/ai-catalog/__tests__/openrouter.sync.test.ts src/modules/ai-catalog/__tests__/models-dev.mapping.test.ts src/modules/ai-catalog/__tests__/ai-catalog.logo-backfill.test.ts --maxWorkers=1` — **passed** (observed: 3 test files passed, 14 tests passed).
- `PROJECTS_DATABASE_URL=postgresql://invalid:invalid@127.0.0.1:9/none PROJECTS_DIRECT_DATABASE_URL=postgresql://invalid:invalid@127.0.0.1:9/none pnpm --filter @876/projects-api typecheck` — **passed for changed files** (observed: 0 TypeScript errors in any changed file; pre-existing package errors per PROJ-687 unchanged).
- `cd apps/api && npx eslint --config eslint.config.mjs src/modules/ai-catalog/sources/models-dev.mapping.ts src/modules/ai-catalog/sources/openrouter.sync.ts src/modules/ai-catalog/ai-catalog.repository.ts src/modules/ai-catalog/ai-catalog.logo-backfill.ts src/modules/ai-catalog/__tests__/openrouter.sync.test.ts src/modules/ai-catalog/__tests__/ai-catalog.logo-backfill.test.ts src/scripts/sync-ai-catalog.ts` — **passed** (observed: exit code 0, 0 errors/warnings).

## Known limitations

- Models whose `developerOrgKey` is `null` are left untouched by the logo backfill (no fallback to `providerKey`), matching the rule that a model's `iconKey` is its developer's logo key.
- Existing database rows are only backfilled when `sync-ai-catalog.ts` is invoked with `--source=all --apply` or `--source=seed --apply` (no migration was added, per constraints).
