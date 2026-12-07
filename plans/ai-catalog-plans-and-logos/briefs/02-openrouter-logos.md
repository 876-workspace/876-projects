# Set bundled logos on OpenRouter catalog records

Issue: PROJ-692

## Objective

Developers, providers and models created by the OpenRouter sync carry their bundled logo, and records already saved without one get it on the next sync.

## Scope

Work only in `/root/wt/ai-catalog-plans`. You may edit files under `apps/api/src/modules/ai-catalog/**` and `apps/api/src/scripts/sync-ai-catalog.ts`. Another worker is editing `sdk/**` and `src/**` in this same folder. Don't touch them.

## Requirements

Do these in order.

1. Read `sources/openrouter.sync.ts` (it writes `logoKey: null` and `iconKey: null` around lines 370 to 440) and `brandKey` in `sources/models-dev.mapping.ts` (line 20), which returns `<category>/<key>` only when that key is in `AI_BRAND_MANIFEST`.
2. Export `brandKey` (or move it to a small shared file in `sources/`) and use it in the OpenRouter sync: organization `logoKey` = `brandKey('organizations', key)`, provider `iconKey` = `brandKey('providers', key)`, model `iconKey` = the developer's logo key. Check how `resolveModelLogoKey` in `sdk/src/shared/ai-branding` treats a model's own logo and keep that behaviour.
3. Add a backfill that fills only null `logoKey` and `iconKey` on existing organizations, providers and models, using the same rules. It must respect apply versus dry run, never overwrite a non-null value, and never change a row whose `sourceKey` is `manual`. Put database access in the module's repository file, following the pattern there.
4. Call the backfill from `sync-ai-catalog.ts` after the sources when `--source=all` or `--source=seed`, and print one line with the counts.
5. Add tests: a new OpenRouter record gets a key; an unbundled one stays null; the backfill fills nulls only, skips manual rows and writes nothing on a dry run.

## Constraints

- Don't commit, push, switch branches, stash or reset.
- Don't connect to a real database. Set `PROJECTS_DATABASE_URL` and `PROJECTS_DIRECT_DATABASE_URL` to `postgresql://invalid:invalid@127.0.0.1:9/none`.
- No migration.

## Out of scope

Adding logo files.

## Verification

- `npx vitest run apps/api/src/modules/ai-catalog/__tests__/openrouter.sync.test.ts apps/api/src/modules/ai-catalog/__tests__/models-dev.mapping.test.ts <your new test file> --maxWorkers=1` (run from the package the test config expects)
- Typecheck `@876/projects-api` and report only errors in files you changed. The package has 251 older type errors (PROJ-687).

## Deliverables

`plans/ai-catalog-plans-and-logos/reports/02-openrouter-logos.md` with Summary, Changed files, Verification results and Known limitations.
