# Bundle all catalog logos and refresh plans hourly

Issue: PROJ-695

## Objective

Every provider and developer with a published logo has it bundled, the hourly sync fills logos and applies shared plans, and the Cursor and OpenRouter plans stay seeded next to the OpenCode ones.

## Scope

Work only in `/root/wt/ai-catalog-plans`, after phases 1 and 2 have written their reports. Read both reports first.

## Requirements

1. In `sdk/src/ai-catalog/seed/plans.ts`, restore the `cursor-pro`, `cursor-ultra` and `openrouter-credits` entries exactly as `git show origin/main:sdk/src/ai-catalog/seed/plans.ts` has them. Keep the new OpenCode entries. Update `seed.test.ts`.
2. Read `src/ai/branding/README.md` and `scripts/`. Bundle a logo for every provider and every lab in `apps/api/src/modules/ai-catalog/sources/models-dev.snapshot.json.gz`, using `pnpm ai-icons:sync --catalogue-json <file> --apply`. Never replace an existing asset. The `https://models.dev/logos/default.svg` placeholder counts as no logo. Never bundle an SVG that fails sanitizing. Report the count and bytes added. Stop and report if the additions exceed 3 MB.
3. In `ai-catalog.internal-routes.ts`, after the two source syncs, apply the shared plans (`applySeedPlans` in `ai-catalog.seed.ts`) and run the logo backfill from phase 2, inside the same advisory lock. A failure in either is reported in the response and doesn't discard the sync results. Add route tests.
4. Make the backfill also set a key that became available after a record was saved, including records from models.dev.

## Constraints

- Don't commit, push, switch branches, stash or reset. Don't connect to a real database.
- Keep the existing model and harness logos.
- Network access only to `models.dev` and the upstreams the icon script already uses.

## Out of scope

Scraping vendor pricing pages.

## Verification

- `pnpm ai-icons:audit`
- `npx vitest run sdk/src/ai-catalog/seed sdk/src/shared/ai-branding apps/api/src/modules/ai-catalog/__tests__/ai-catalog.internal-routes.test.ts --maxWorkers=1` (by package)
- `pnpm --filter @876/projects typecheck`

## Deliverables

`plans/ai-catalog-plans-and-logos/reports/03-all-logos-and-hourly-refresh.md` with Summary, Changed files, logo count and bytes, Verification results and Known limitations.
