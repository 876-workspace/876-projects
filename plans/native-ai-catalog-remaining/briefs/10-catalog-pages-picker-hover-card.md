# Build the catalog pages, model picker and model hover card

Issue: PROJ-363 · Plan: Native AI catalog, Phase 10 · Worker: Claude `claude-sonnet-5-5` high on claude2

## Objective

The catalog becomes something people browse and use. This phase:

- rebuilds the AI catalogue pages under `/runs/ai-catalog`: search, the model page, and the developer, family, harness, provider and plan pages;
- adds a model picker used wherever a model is chosen;
- adds a hover card on every model name in the app;
- shows requested versus effective effort on executions (D17).

## Where you work

Only in `/root/wt/native-ai-catalog` (branch `feat/native-ai-catalog`, Phases 1–4, 7, 9 and 11 committed). Read `D05`, `D11`, `D13` and `D17` in `plans/native-ai-catalog/decisions/`, the reports of Phases 7, 9 and 11 in `plans/native-ai-catalog/reports/`, and the frontend rules index `.agents/rules/frontend/index.md` (open only the rows that match: pages, components, copy). For Next.js routing, read the version-local guide in `node_modules/next/dist/docs/` first.

## Facts you need (verified 2026-12-06)

**Existing pages**

- `src/app/(app)/runs/ai-catalog/page.tsx` (212 lines, lists) and `_components/catalog-lists.tsx` (283) and `catalog-relationship-detail.tsx` (180).
- `models/[key]/page.tsx` (218), `harnesses/[key]/page.tsx` (177), `providers/[key]`, `routes/[key]` and `organizations/[key]` (about 55 lines each).
- Components: `src/features/delivery/components/catalog-entries.tsx`, `catalog-usage.tsx` and `catalog-observation-review.tsx`.
- The sub-navigation entry `{ label: 'AI catalogue', href: '/runs/ai-catalog' }` is in `src/features/delivery/components/runs-workspace.tsx:85`. UI copy in this area spells it "catalogue"; keep that spelling in visible copy.

**APIs available**

- Phase 9 search: `GET …/ai-catalog/search` (results with `familyPath`, `efforts`, `usage30d`, `installed`, `deprecated`), `families`, `families/:key`, `developers` and `developers/:key`. SDK methods: `projects.delivery.catalog.search`, `families`, `family`, `developers` and `developer`.
- Existing: `models/:key`, `harness-models?modelKey=`, `provider-models?modelKey=` and `usage/:kind/:key` (organization usage for a catalog entity; see `getCatalogUsage` in `apps/api/src/modules/ai-catalog/ai-catalog.repository.ts:45`).
- Phase 7: prices live in `AiModelRoutePricing`, with open rows where `effectiveTo` is null. The usage summary has `costBasis`, `cost`, `unpricedObservations`, `cacheHitRate` and `cacheSavings`.
- Phase 8: AI plans list with `shared` and `families` (`projects.delivery.aiPlans`).
- Phase 11: developer and provider logos.

**Web conventions**

- Server data through `projects` from `src/lib/clients/projects.ts`.
- Browser calls go through Next route handlers under `src/app/api/` (pattern: `src/app/api/ai-catalog/observations/[id]/reconcile/route.ts`, which uses `requireApiAccess({ module: 'delivery', permission: ... })`, then `projects.delivery…`, then `apiJson`).
- Design system: `src/design-system/overlays/{command,popover,tooltip,sheet,dialog}.tsx`, `src/design-system/primitives/badge`, `src/design-system/data/card`, and `src/components/ui/components/hover-card.tsx`.
- Brand icon: `AiBrandIcon` (`src/ai/branding/react/ai-brand-icon.tsx`, props `iconKey`, `name` and `size` 14/16/20/24).

**Where model names show** (each must use the new `ModelName` component)

- `src/features/delivery/components/`: `execution-attribution.tsx`, `execution-tree.tsx`, `run-runtime-data.tsx`, `execution-detail-data.tsx`, `execution-runtime-snapshot.tsx`, `timeline/timeline-usage-card.tsx`, `timeline/timeline-step-list.tsx` and `runs-grid-model.ts` (where it renders);
- `src/features/agents/presence/agent-row.tsx` and `live-scope-card.tsx` (the live view);
- `src/features/reports/components/ai-delivery-data.tsx`;
- `src/features/reviews/quality-summary.tsx` and `report-review-context.tsx`.

**Where a model is chosen** (each must use the picker)

- `src/features/delivery/components/report-library-filters.tsx` (the `modelKey` text field; Phase 4 removed its hard-coded list);
- `src/features/delivery/components/catalog-observation-review.tsx` (a free-text "Canonical model key" input).

## Requirements

1. **Model price endpoint.**
   - Add `GET /v1/organizations/:organizationId/ai-catalog/models/:key/prices` in `apps/api/src/modules/ai-catalog/`. It returns the open pricing rows for the model, grouped by route: `[{ routeKey, routeName, providerKey, providerName, serviceTier, inputPerMillion, outputPerMillion, cachedInputPerMillion, cacheWritePerMillion, reasoningPerMillion, pricingRules, currency, effectiveFrom, sourceKey }]`.
   - Rates are decimal strings. Never convert them to floats.
   - Order: the developer's direct route first, then the rest by input price.
   - Add the SDK method `catalog.modelPrices(organizationId, key)` and its schema.
2. **`ModelName`** in `src/ai/catalog/model-name.tsx`.
   - Props: `{ modelKey: string | null; rawModelIdentifier?: string | null; effort?: string | null; name?: string | null; iconKey?: string | null; size?: 14 | 16 | 20; showEffort?: boolean }`.
   - It renders the developer icon, the model name (or the raw identifier when the key is null, with an "Unknown model" tooltip), and the effort as a small muted suffix (`· high`).
   - When the key is set, the name is a link to `/runs/ai-catalog/models/<key>`, wrapped in the hover card.
3. **Hover card** in `src/ai/catalog/model-hover-card.tsx`.
   - It uses `src/components/ui/components/hover-card.tsx`, opens on hover and focus, and loads data lazily on first open from a new route handler `src/app/api/ai-catalog/models/[key]/summary/route.ts`. Its permission is the same module read the catalog pages use; check `requireApiAccess` usages for a read permission.
   - The handler returns the model, family path, efforts, context window, max output, knowledge cutoff, release date, lifecycle, open weights, a capability list, the developer direct-route price (input/output per million), and the organization's 30-day execution count.
   - The card shows:
     - name, developer and family path;
     - badges "New" (released in the last 30 days) and "Deprecated";
     - a definition list: Context, Max output, Efforts, Knowledge, Released, and API price (input / output per 1M, labelled "API list price");
     - "Used 30 days: N runs";
     - a "View model" link.
   - Unknown values show "—".
   - Cache responses per key for the page session.
4. **Model picker** in `src/ai/catalog/model-picker.tsx`.
   - It uses `src/design-system/overlays/command.tsx` inside a popover, and searches through a route handler `src/app/api/ai-catalog/search/route.ts` that proxies Phase 9 search (debounced 200 ms).
   - Capability chips (D05): "Can use tools", "Reasoning", "Image input", "Open weights", "Text output".
   - Each row shows the icon, name, developer · family, "New" or "Deprecated" badges, and "Installed" when `installed`.
   - Groups: "Used recently" (`usage30d > 0`) first, then "All models". No model is hidden.
   - An optional effort step: when `withEffort` is set and the chosen model has efforts, show them as a segmented control after selection. Effort-only queries ("high") pre-select the effort.
   - Props: `{ value: { modelKey: string; effort?: string } | null; onChange; withEffort?: boolean; placeholder?: string }`.
   - Free text that matches nothing can still be submitted as a raw key, labelled "Use “<text>” (not in catalogue)" (D07: unknown models never block).
   - Replace the two choosing sites listed above.
5. **Pages** under `src/app/(app)/runs/ai-catalog/`:
   - **`page.tsx` (catalogue home):**
     - a search input with capability chips;
     - results as a list of `ModelName` rows with developer, family, efforts, context, the API input/output price, and "Used 30d";
     - a "Developers" strip (logos and model counts from `developers`) linking to developer pages;
     - tabs or links to Harnesses, Providers and Plans.
     - Keep URLs shareable (query in search params).
   - **`models/[key]/page.tsx`:**
     - Header: icon, name, developer, family breadcrumb, lifecycle badge, "New"/"Deprecated".
     - Sections:
       1. Specifications: context, max output, knowledge cutoff, release date, last updated, open weights, input and output modalities, capabilities.
       2. Effort levels.
       3. Prices by provider: a table from the price endpoint. Mark the developer route "Used for API-equivalent cost", note context tiers in plain words ("Above 200K input tokens: $X / $Y"), and show the fast tier as its own row.
       4. Harnesses that run it: from harness bindings, with raw identifiers and the implied effort for suffixed names.
       5. Usage in this organization: 30-day executions by effort, API-equivalent cost with its basis label and the unpriced count, and the latest 10 executions with links.
       6. Aliases and external links: models.dev and documentation.
   - **`developers/[key]/page.tsx`** replaces `organizations/[key]`; delete the old route. It shows the logo, name and website, the family tree with model counts, models ordered as search, and providers.
   - **`families/[key]/page.tsx`:** the family path, child families, and models.
   - **`harnesses/page.tsx`** (list) and the existing `harnesses/[key]`, updated to show bindings with implied effort.
   - **`providers/[key]`:** offerings with prices.
   - **`plans/page.tsx`:** shared and private plans (Phase 8), with prices, included families and source link. "Shared" or "Private" badge.
   - Remove `_components/catalog-lists.tsx` and `catalog-relationship-detail.tsx` if the new pages replace them. Delete unused code rather than leaving it.
6. **Requested versus effective effort (D17).** On the execution detail (`execution-detail-data.tsx`), when launch provenance has a requested effort that differs from `reasoningCanonical`, show "Requested high, ran medium". When the effort came from the model identifier (`runtimeConfiguration` source `model-identifier`, Phase 3), show "from model name" in the tooltip.
7. **Replace model-name renderings** in every file listed under "Where model names show" with `ModelName`, passing the effort where the row has one. Don't change those components' layout otherwise.
8. **Phone width.** Every new page works at 390 px. Tables become stacked rows, and the hover card falls back to a tap that opens the card as a sheet (`src/design-system/overlays/sheet.tsx`) on touch devices.
9. **Tests:**
   - `ModelName` (known, unknown, effort);
   - the hover card (lazy load, unknown values);
   - the picker (search, groups, effort step, free text);
   - the model page sections with mocked SDK data;
   - the requested-versus-ran label;
   - the price endpoint service test.
   - Follow the existing tests next to each component.

## Constraints

- Before any command, set `PROJECTS_DATABASE_URL` and `PROJECTS_DIRECT_DATABASE_URL` to `postgresql://invalid:invalid@127.0.0.1:9/none`. Don't run `*-db` or integration test configs.
- No Prisma schema changes and no migrations.
- Don't edit `apps/api/src/modules/ai-catalog/sources/**`, the resolver, attribution, `delivery.usage.ts`, `cli/**` or `mcp/**`.
- Don't edit `src/design-system/theme/tokens.css`. Use existing design-system components; add none to `src/design-system/` unless an equivalent is missing, and say so in the report.
- Copy: sentence case, plain words, no exclamation marks. Visible copy in this area says "catalogue".
- Pre-launch: no compatibility redirects for removed routes, no re-exports.
- Heavy commands only through `eight76 heavy --class check -- <command>`; vitest by path with `--maxWorkers=1`. Don't run the whole web suite.
- Don't commit, push, switch branches, stash or reset.

## Out of scope

Report pages (Phase 12), admin inbox, sync status and the deprecation banner (Phase 13), the comparison view (D13 later).

## Verification

Run and report each with its real output:

- `pnpm --filter @876/projects typecheck`, `pnpm --filter @876/projects-api typecheck`
- web: `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit -p tsconfig.json`
- `npx vitest run src/ai/catalog "src/app/(app)/runs/ai-catalog" src/features/delivery/components src/features/agents/presence --maxWorkers=1`
- `npx vitest run apps/api/src/modules/ai-catalog --maxWorkers=1` (from `apps/api`)
- Screenshots at 390 px and 1280 px (deviceScaleFactor 1) of the catalogue home, a model page, the picker open and a hover card. Run the app with `pnpm dev`, against mocked data if the API isn't reachable, and use Playwright's pre-installed Chromium. Save them in `plans/native-ai-catalog/reports/10-screens/`.

## Deliverables

Write `plans/native-ai-catalog/reports/10-catalog-pages-picker-hover-card.md`: Summary, Changes, Changed files, the screenshots list, Verification table, Deviations, Known limitations.

## Continuation after a lost worker

The first worker ran about 40 minutes and its process disappeared before it filed a report. Its changes are in the working tree (catalog API routes and serializers, `src/app/(app)/runs/ai-catalog/**`, `src/ai/catalog/`, price types in `sdk/src/types.ts`). Run `git status` and `git diff` first, read what exists, and finish only what the requirements above still lack: do not redo finished files. Another worker (Brief 12, AI reports) edits `apps/api/src/modules/reports`, `sdk/src/reports`, `src/features/reports` and the execution views in the same tree; don't touch those. Another worker edits only `cli/`. File your report early (`execution.report`, status partial) and again when done, so a lost process leaves a record. Run the scoped tests for your files only; no full typecheck (the orchestrator runs it once at the end).
