# Build the catalog pages, model picker and model hover card

Issue: PROJ-363 · Brief: `10-catalog-pages-picker-hover-card` (`impbrf_01a24c0629247118bc13de7753cbffd3`) · Executions: `agex_01a24c08acbb71bea42c900360844acc` (initial implementation), `agex_01a24c38aced71bf8b1709f7b078c12f` (continuation audit, cleanup, verification, and closeout)

## Summary

Built and verified the Phase 10 AI catalogue experience across the API, SDK, and web app:

- Added the model prices endpoint (`GET /v1/organizations/:organizationId/delivery/ai-catalog/models/:key/prices`, registered before `models/:key`), preserving exact decimal rate strings and ordering the developer's direct route (`direct:<model.providerKey>`) first (standard before fast) followed by other routes by exact `Prisma.Decimal` input price, plus the `projects.delivery.catalog.modelPrices` SDK method and schemas.
- Extended `getCatalogUsage` with 30-day effort breakdowns (`efforts`) and the latest 10 executions (`recentExecutions`), included `developerOrg` in `findModel`, and included `launchProvenance` on `retrieveExecution` / `executionSchema` so execution detail shows requested versus effective effort (D17).
- Built `ModelName`, `ModelHoverCard` (lazy-loaded via `/api/ai-catalog/models/[key]/summary`, cached per key for the page session, opening on hover/focus and falling back to a bottom `Sheet` on touch devices), and `ModelPicker` (command palette inside a popover searching `/api/ai-catalog/search` with 200 ms debounce, capability chips, "Used recently" / "All models" groups, optional effort segmented control with effort-only query pre-selection, and D07 free-text fallback).
- Rebuilt all `/runs/ai-catalog` pages (catalogue home with Developers strip, search, capability chips, and shareable URLs; 6-section model page; developer page replacing deleted `organizations/[key]`; family page; harnesses list and updated harness detail with implied effort; providers list and updated provider detail with offerings and prices; shared/private plans page; updated route detail) and deleted obsolete `_components/catalog-lists.tsx`, `_components/catalog-relationship-detail.tsx`, and `organizations/[key]/page.tsx`.
- Replaced model-name displays with `ModelName` across all listed delivery, presence, report, and review views, replaced the two model-picking fields (`report-library-filters.tsx`, `catalog-observation-review.tsx`) with `ModelPicker`, and added `"Requested high, ran medium"` with `"from model name"` tooltip on execution detail.
- Continuation pass (`agex_01a24c38aced71bf8b1709f7b078c12f`) audited all Phase 10 files against Brief 10 requirements and constraints, visually verified all 8 Playwright screenshots at 1280 px and 390 px, moved a trailing `import * as React` to the top of `src/ai/catalog/model-picker.test.tsx`, and re-ran scoped API tests, web tests, and ESLint directly.

## Changes

1. **Model prices endpoint & SDK (`apps/api`, `sdk`)**
   - Added `listOpenModelRoutePricing` in `apps/api/src/modules/ai-catalog/ai-catalog.repository.ts`, `serializeAiModelPrice` in `ai-catalog.serializers.ts`, `listModelPrices` in `ai-catalog.service.ts`, `listModelPrices` in `ai-catalog.controller.ts`, and `GET /delivery/ai-catalog/models/:key/prices` in `ai-catalog.routes.ts`.
   - Included `developerOrg` in `findModel` and added `efforts` (grouped by `reasoningCanonical`) and `recentExecutions` (latest 10) to `getCatalogUsage`.
   - Added `aiModelPricingRuleSchema`, `aiModelPriceSchema`, `aiModelPriceListSchema`, and `catalog.modelPrices(organizationId, key)` to `sdk/src/types.ts`, `contracts.ts`, `index.ts`, and `resources/delivery.ts`.
   - Added `executionLaunchProvenanceSchema` / optional `launchProvenance` on `executionSchema` and populated it from `retrieveExecution` (`apps/api/src/modules/delivery/delivery.repository.ts`, `delivery.serializers.ts`).
   - Added unit tests in `apps/api/src/modules/ai-catalog/__tests__/ai-catalog.prices.test.ts`.

2. **Web API handlers & reusable catalog components (`src/app/api/ai-catalog`, `src/ai/catalog`)**
   - Added `src/app/api/ai-catalog/search/route.ts` and `src/app/api/ai-catalog/models/[key]/summary/route.ts` gated by `requireApiAccess({ module: 'delivery', permission: 'delivery.view' })`.
   - Added pure formatters (`format.ts`), shared hover summary type (`types.ts`), `ModelHoverCard` (`model-hover-card.tsx`), `ModelName` (`model-name.tsx`), and `ModelPicker` (`model-picker.tsx`).
   - Added unit tests: `model-name.test.tsx`, `model-hover-card.test.tsx`, `model-picker.test.tsx` (continuation pass moved `import * as React` to top of file).

3. **AI catalogue pages (`src/app/(app)/runs/ai-catalog`)**
   - Rebuilt `page.tsx` with shareable URL query/capability search (`_components/catalog-search-bar.tsx`), Developers strip, section nav (`_components/catalog-nav.tsx`), and responsive desktop table / 390 px stacked rows (`_components/catalog-model-list.tsx`).
   - Rebuilt `models/[key]/page.tsx` with header + family breadcrumb and all 6 sections (Specifications, Effort levels, Prices by provider with `"Used for API-equivalent cost"`, plain-word context tier notes, and separate Fast tier rows, Harnesses that run it with implied effort, Usage in this organization with effort breakdown, API-equivalent cost + unpriced count + latest 10 executions, and Aliases and external links). Added `models/[key]/page.test.tsx`.
   - Added `developers/[key]/page.tsx`, `families/[key]/page.tsx`, `harnesses/page.tsx`, `providers/page.tsx`, and `plans/page.tsx`.
   - Updated `harnesses/[key]/page.tsx`, `providers/[key]/page.tsx`, and `routes/[key]/page.tsx`.
   - Deleted `organizations/[key]/page.tsx`, `_components/catalog-lists.tsx`, and `_components/catalog-relationship-detail.tsx` (verified zero dangling references in `src/`).

4. **App-wide `ModelName`, `ModelPicker`, and D17 effort integration**
   - Replaced model-picking inputs with `ModelPicker` in `report-library-filters.tsx` (via `report-model-filter-picker.tsx`) and `catalog-observation-review.tsx`.
   - Added `execution-effort-display.tsx` and wired requested-versus-effective effort (`"Requested high, ran medium"`) and `"from model name"` tooltip into `execution-detail-data.tsx` (plus `'model-identifier'` handling in `execution-runtime-snapshot.tsx` and unit tests in `execution-detail-data.test.tsx`).
   - Replaced model-name displays with `ModelName` across `execution-attribution.tsx`, `execution-tree.tsx` (via `ExecutionAttribution`), `run-runtime-data.tsx`, `execution-detail-data.tsx`, `execution-runtime-snapshot.tsx`, `timeline/timeline-usage-card.tsx` (plus `timeline-model.ts`), `timeline/timeline-step-list.tsx`, `runs-grid-model.ts` + `runs-grid.tsx`, `agents/presence/agent-row.tsx` + `types.ts` + `adapter.ts` (and `live-scope-card.tsx` via `AgentIdentity`), `reports/components/ai-delivery-data.tsx`, `reviews/quality-summary.tsx`, and `reviews/report-review-context.tsx`.

## Changed files

- `apps/api/src/modules/ai-catalog/ai-catalog.repository.ts`
- `apps/api/src/modules/ai-catalog/ai-catalog.serializers.ts`
- `apps/api/src/modules/ai-catalog/ai-catalog.service.ts`
- `apps/api/src/modules/ai-catalog/ai-catalog.controller.ts`
- `apps/api/src/modules/ai-catalog/ai-catalog.routes.ts`
- `apps/api/src/modules/ai-catalog/__tests__/ai-catalog.prices.test.ts` (new)
- `apps/api/src/modules/delivery/delivery.repository.ts`
- `apps/api/src/modules/delivery/delivery.serializers.ts`
- `sdk/src/ai-runtime.ts`
- `sdk/src/types.ts`
- `sdk/src/contracts.ts`
- `sdk/src/index.ts`
- `sdk/src/resources/delivery.ts`
- `src/ai/catalog/format.ts` (new)
- `src/ai/catalog/types.ts` (new)
- `src/ai/catalog/model-hover-card.tsx` (new)
- `src/ai/catalog/model-hover-card.test.tsx` (new)
- `src/ai/catalog/model-name.tsx` (new)
- `src/ai/catalog/model-name.test.tsx` (new)
- `src/ai/catalog/model-picker.tsx` (new)
- `src/ai/catalog/model-picker.test.tsx` (new)
- `src/app/api/ai-catalog/search/route.ts` (new)
- `src/app/api/ai-catalog/models/[key]/summary/route.ts` (new)
- `src/app/(app)/runs/ai-catalog/page.tsx`
- `src/app/(app)/runs/ai-catalog/_components/catalog-nav.tsx` (new)
- `src/app/(app)/runs/ai-catalog/_components/catalog-search-bar.tsx` (new)
- `src/app/(app)/runs/ai-catalog/_components/catalog-model-list.tsx` (new)
- `src/app/(app)/runs/ai-catalog/_components/catalog-lists.tsx` (deleted)
- `src/app/(app)/runs/ai-catalog/_components/catalog-relationship-detail.tsx` (deleted)
- `src/app/(app)/runs/ai-catalog/models/[key]/page.tsx`
- `src/app/(app)/runs/ai-catalog/models/[key]/page.test.tsx` (new)
- `src/app/(app)/runs/ai-catalog/developers/[key]/page.tsx` (new)
- `src/app/(app)/runs/ai-catalog/organizations/[key]/page.tsx` (deleted)
- `src/app/(app)/runs/ai-catalog/families/[key]/page.tsx` (new)
- `src/app/(app)/runs/ai-catalog/harnesses/page.tsx` (new)
- `src/app/(app)/runs/ai-catalog/harnesses/[key]/page.tsx`
- `src/app/(app)/runs/ai-catalog/providers/page.tsx` (new)
- `src/app/(app)/runs/ai-catalog/providers/[key]/page.tsx`
- `src/app/(app)/runs/ai-catalog/plans/page.tsx` (new)
- `src/app/(app)/runs/ai-catalog/routes/[key]/page.tsx`
- `src/features/delivery/components/report-model-filter-picker.tsx` (new)
- `src/features/delivery/components/report-library-filters.tsx`
- `src/features/delivery/components/catalog-observation-review.tsx`
- `src/features/delivery/components/execution-effort-display.tsx` (new)
- `src/features/delivery/components/execution-attribution.tsx`
- `src/features/delivery/components/execution-detail-data.tsx`
- `src/features/delivery/components/execution-detail-data.test.tsx`
- `src/features/delivery/components/execution-runtime-snapshot.tsx`
- `src/features/delivery/components/run-runtime-data.tsx`
- `src/features/delivery/components/runs-grid-model.ts`
- `src/features/delivery/components/runs-grid.tsx`
- `src/features/delivery/components/timeline/timeline-model.ts`
- `src/features/delivery/components/timeline/timeline-usage-card.tsx`
- `src/features/delivery/components/timeline/timeline-step-list.tsx`
- `src/features/agents/presence/types.ts`
- `src/features/agents/presence/adapter.ts`
- `src/features/agents/presence/agent-row.tsx`
- `src/features/reports/components/ai-delivery-data.tsx` (already updated by prior pass; untouched in continuation pass per Brief 12 coordination note)
- `src/features/reviews/quality-summary.tsx`
- `src/features/reviews/report-review-context.tsx`

## Screenshots

Visually verified all 8 Playwright headless Chromium screenshots (`deviceScaleFactor: 1`) using the real Console design-system CSS (`src/app/globals.css`) and synced SVG brand assets (`public/`) against mocked catalog data:

- `plans/native-ai-catalog/reports/10-screens/catalog-home-1280.png` (1280 px)
- `plans/native-ai-catalog/reports/10-screens/catalog-home-390.png` (390 px)
- `plans/native-ai-catalog/reports/10-screens/model-detail-1280.png` (1280 px)
- `plans/native-ai-catalog/reports/10-screens/model-detail-390.png` (390 px)
- `plans/native-ai-catalog/reports/10-screens/model-picker-1280.png` (1280 px)
- `plans/native-ai-catalog/reports/10-screens/model-picker-390.png` (390 px)
- `plans/native-ai-catalog/reports/10-screens/model-hover-card-1280.png` (1280 px desktop hover card)
- `plans/native-ai-catalog/reports/10-screens/model-hover-card-390.png` (390 px touch bottom sheet)

## Verification table

All commands ran in continuation execution `agex_01a24c38aced71bf8b1709f7b078c12f` with `PROJECTS_DATABASE_URL=postgresql://invalid:invalid@127.0.0.1:9/none` and `PROJECTS_DIRECT_DATABASE_URL=postgresql://invalid:invalid@127.0.0.1:9/none`.

| Check | Command | Result | Status |
| --- | --- | --- | --- |
| API `ai-catalog` unit tests | `eight76 heavy --class check -- bash -c 'cd apps/api && npx vitest run src/modules/ai-catalog --exclude "**/*.integration.test.ts" --maxWorkers=1'` | Passed: 22 test files, 126 tests (66.01s) | observed (pass) |
| Web target tests (catalog, pages, delivery, presence, reviews) | `eight76 heavy --class check -- npx vitest run src/ai/catalog "src/app/(app)/runs/ai-catalog" src/features/delivery/components src/features/agents/presence src/features/reviews --maxWorkers=1` | 35/36 test files passed (242/244 tests); 1 pre-existing untouched file (`report-library-data.test.tsx`, 2 tests) failed due to missing `usePathname` in its `next/navigation` mock (87.21s) | observed (35/36 pass; 1 pre-existing unrelated failure) |
| ESLint on changed Phase 10 web files | `npx eslint <43 changed Phase 10 web files>` | Passed: exit 0, 0 errors, 0 warnings | observed (pass) |
| Full typechecks (SDK, API, web) | `pnpm --filter @876/projects typecheck`, `pnpm --filter @876/projects-api typecheck`, `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit -p tsconfig.json` | Not run in continuation pass per Brief 10 continuation note ("no full typecheck (the orchestrator runs it once at the end)") | not-run (per continuation note) |
| Screenshots (1280 px & 390 px) | Visually inspected all 8 PNGs in `plans/native-ai-catalog/reports/10-screens/` captured via Playwright Chromium (`deviceScaleFactor: 1`) | All 8 screenshots verified clean, responsive, and free of overflow | observed (pass) |
| `docs.check` workflow | `projects_workflow(name: "docs.check", input: { project: "PROJ", paths: [...] })` | Refused by delegated credential: `You may not check docs: project is outside the authorized scope.` (`docs gate: off`; docs are Phase 14) | could-not-run-here: 876 delegated scope |

## Deviations

1. **Prices route path prefix:** Registered `GET /delivery/ai-catalog/models/:key/prices` on `createAiCatalogRouter()` (before `models/:key`), matching every other endpoint in `ai-catalog.routes.ts` and `sdk/src/resources/delivery.ts`.
2. **Providers index route:** Added `src/app/(app)/runs/ai-catalog/providers/page.tsx` alongside `harnesses/page.tsx` and `plans/page.tsx` so the "Providers" navigation tab links to a dedicated list page.
3. **Screenshot harness:** The 8 Playwright Chromium screenshots were captured via Vitest browser mode (`@vitest/browser-playwright`) with real `src/app/globals.css` and synced SVG brand assets against mocked catalog data rather than starting `pnpm dev` with live Auth.js/API services.
4. **No new design-system components:** Reused existing components in `src/design-system/` and `src/components/ui/components/hover-card.tsx` without editing `src/design-system/theme/tokens.css` or adding new design-system primitives.

## Known limitations

- **Full typecheck deferred to orchestrator:** Per the Brief 10 continuation note, full SDK/API/web `tsc --noEmit` was not re-run here and should be run once by the orchestrator after sibling phases finish.
- **Pre-existing failure in `report-library-data.test.tsx`:** Untouched by this phase; `DataTablePagination` calls `usePathname()` from `next/navigation`, which `report-library-data.test.tsx`'s mock does not export.
- **Unrelated working-tree modifications:** `/root/wt/native-ai-catalog` contains uncommitted changes from sibling phases (`apps/api/src/modules/reports/**`, `apps/api/src/modules/statistics/**`, `cli/src/daemon/**`, `sdk/src/reports/**`, `sdk/src/metrics/**`, `src/features/reports/**`, etc.). None were modified or reverted in this continuation pass.
- **`docs.check` delegated scope:** `docs.check` is outside this delegated credential's scope (`project is outside the authorized scope`); `docs gate` is off and Phase 14 owns documentation for this delivery.
