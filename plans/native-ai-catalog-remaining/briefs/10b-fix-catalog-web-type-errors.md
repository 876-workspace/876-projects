# Fix the catalog web type errors

Issue: PROJ-363 · Plan: Native AI catalog, Phases 10 and 12 (corrective fix) · Worker: Codex `gpt-6.1-terra` high

## Objective

The web app typecheck shows three errors in files Briefs 10 and 12 changed. Fix them. Nothing else changes.

## Where you work

`/root/wt/native-ai-catalog`, branch `feat/native-ai-catalog`. Edit only the three files below and their tests. Another worker edits `apps/api/src/modules/reports`; leave it alone.

## The errors

1. `src/app/(app)/runs/ai-catalog/page.tsx(113,5)` and `src/app/api/ai-catalog/search/route.ts(53,5)`: `capability` does not exist in `AiCatalogSearchQuery & RequestOptions`; the SDK type (`sdk/src/types.ts`, `AI_CATALOG_SEARCH_CAPABILITIES`, `AiCatalogSearchQuery`) names the field `capabilities`. Read the SDK query type and the API route's parser first. Pass the field the SDK expects, keeping the URL parameter the page uses. If the page sends a single capability, send `[capability]` or the comma form the SDK type allows.
2. `src/features/reports/ai-delivery-drilldown.ts(249,5)`: `string | null` is not assignable to `string`. Read the target type and either make the field nullable where the null is meaningful (unknown) or fall back to the same placeholder the neighbouring fields use. Don't cast.

## Checks

From the repo root: run the vitest files for the pages and `ai-delivery-drilldown` (`PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false pnpm exec vitest run <files> --maxWorkers=1`), then `NODE_OPTIONS=--max-old-space-size=5120 node node_modules/typescript/bin/tsc --noEmit -p . > /tmp/tsc-web-fix.log; grep -c 'error TS' /tmp/tsc-web-fix.log`. The count must be 0. Report the counts in `plans/native-ai-catalog-delivery/reports/10-catalog-pages.md` under "Typecheck fixes" (create it if missing).
