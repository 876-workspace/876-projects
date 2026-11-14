---
brief: 16b-docs-hub-and-product-pages
status: complete
result: Readers open Docs from the sidebar to see every Project's products, Start here sets and Reference row, navigate product tabs and doc set menus, and view Product and Doc set columns in Coverage.
worker:
  harness: antigravity
  model: gemini-4-argon-high
  effort: high
  contributors: 2
attempt: 1
---

# Phase 16b report: Docs hub and product pages

## Outcome

complete. Two workers contributed to this phase (the first worker implemented the routes, components and unit/component tests before running out of quota; the second worker audited the implementation against the brief, cleaned up lint/formatting issues, ran the full verification suite and wrote this report).

The sidebar's `Plan` group now includes `Docs` (`/docs`) directly after `Projects`, gated on `{ module: 'documentation', permission: 'projects.view' }`. Opening `/docs` lists up to 25 readable Projects in parallel and renders a `DocsProjectBlock` for each Project that has visible documentation, with the per-Project search box shown when the reader has a single Project, or `Nothing here yet.` when no Project has visible pages. Each Project's Docs tab (`/projects/[projectId]/docs`), Project set page (`/projects/[projectId]/docs/sets/[setKey]`), Product page (`/projects/[projectId]/docs/products/[productKey]`), Product doc set page (`/projects/[projectId]/docs/products/[productKey]/[setKey]`), and Page reader (`/projects/[projectId]/docs/[...key]`) render the D27 breadcrumb, tab bar, left set menu (`DocsSetMenuNav`) and previous/next links. Maintain's Coverage table (`ProjectDocsReadiness`) replaces `Kind` with `Product` and `Doc set` derived from the catalog and set menus.

## Changes

| Path | Change |
| ---- | ------ |
| `sdk/src/product/navigation.ts` | Add `docs` entry (`href: '/docs'`, `icon: 'forms'`, `colorClassName: 'text-teal-500 dark:text-teal-400'`, `requires: { module: 'documentation', permission: 'projects.view' }`) to `plan` after `projects` |
| `src/components/shell/nav-config.test.ts` | Assert `/docs` placement after `/projects` and module gating on `documentation` |
| `src/features/docs/docs-catalog.ts` (+ `docs-catalog.test.ts`, `docs-catalog-fixtures.ts`) | Pure helpers for catalog URLs, product/project/placement tabs, breadcrumbs, set menu selection, prev/next ordering, visible page IDs and Coverage placement labels |
| `src/features/docs/docs-unit-data.ts` | `loadDocsCatalog`, `loadDocsSetMenu`, `loadAllDocsMenus`; replace per-page unit loop in `loadHiddenDocsPageIds` with the union of set menus plus overview page keys |
| `src/features/docs/components/docs-project-block.tsx` | Project block with heading, `Start here` cards, product cards with set links, and `Reference` row (`{setLabel} · {productName}`) |
| `src/features/docs/components/docs-product-tabs.tsx` | Horizontally scrollable doc set tab bar with `aria-current="page"` on the active tab |
| `src/features/docs/components/docs-set-menu.tsx` | Left menu (`DocsSetMenuNav`) with groups, items, `#anchor` links, HTTP method badges, depth indentation and active item selection |
| `src/features/docs/components/docs-set-view.tsx` | Shared doc set landing view for both product sets and Project sets |
| `src/features/docs/components/docs-breadcrumb.tsx` | `Docs ▸ Project ▸ product ▸ doc set` breadcrumb component |
| `src/features/docs/components/docs-hub-data.tsx` (+ `docs-hub-data.test.tsx`) | Loads up to 25 readable Projects and their catalogs in parallel; renders search when the reader has one Project, blocks for Projects with pages, or `Nothing here yet.` |
| `src/features/docs/components/docs-catalog-ui.test.tsx` | Component tests for `DocsProjectBlock`, `DocsProductTabs`, `DocsSetMenuNav`, `DocsBreadcrumb` and `DocsSetView` |
| `src/features/docs/components/docs-data.tsx` (+ `docs-data.test.tsx`) | `DocsHomeData` renders `DocsProjectBlock`; `DocsPrevNext` uses `DocsSetMenu`; `DocsEntityRelations` renders `Related` heading; remove `DocsNavData` |
| `src/features/docs/components/docs-unit-nav.tsx` | Deleted (replaced by `DocsSetMenuNav`; staged by the first worker with `git rm` and included in commit `972bde2e`) |
| `src/features/docs/docs-tree.ts` (+ `docs-tree.test.ts`), `src/features/docs/docs-units.ts` (+ `docs-units.test.ts`) | Remove retired nav tree and unit nav grouping helpers |
| `src/app/(app)/docs/page.tsx` (+ `page.test.tsx`) | Organization-level `/docs` hub route and `generateMetadata` (`Docs`) |
| `src/app/(app)/projects/[projectId]/docs/page.tsx` | Project Docs tab with Read/Maintain toggle, search and `DocsHomeData` |
| `src/app/(app)/projects/[projectId]/docs/sets/[setKey]/page.tsx` (+ `page.test.tsx`) | Project doc set route (`Docs ▸ Project ▸ set`), Project set tabs, indented child pages, and metadata (`{setLabel} · {projectName}`) |
| `src/app/(app)/projects/[projectId]/docs/products/[productKey]/page.tsx` (+ `page.test.tsx`) | Product route with Overview tab active, inline `DocsDetail` + `DocsToc` when an overview page exists or set list with page counts when none exists, and metadata (`{productName} · Docs`) |
| `src/app/(app)/projects/[projectId]/docs/products/[productKey]/[setKey]/page.tsx` (+ `page.test.tsx`) | Product doc set route (`DocsSetView`), `notFound()` on unknown product/set, and metadata (`{setLabel} · {productName}`) |
| `src/app/(app)/projects/[projectId]/docs/[...key]/page.tsx` (+ `page.test.tsx`) | Reader page with 3- or 4-part breadcrumb, active tab bar, `DocsSetMenuNav`, `Related` entity links, and menu-ordered prev/next |
| `src/app/(app)/projects/[projectId]/docs/revisions/[...key]/page.tsx` | Use `DocsSetMenuNav` from the page's placement |
| `src/features/projects/docs/project-docs-readiness.tsx` (+ `project-docs-readiness-data.tsx`, `project-docs-readiness.test.tsx`) | Replace `Kind` column with `Product` and `Doc set` populated from catalog set menus |
| `src/features/docs/components/docs-reader.test.tsx`, `docs-mobile.test.tsx`, `docs-units.test.tsx`, `src/app/api/projects/[projectId]/docs/markdown/[...key]/route.test.ts` | Add `placement` to hand-built `DocsPageDetail` fixtures and mock catalog/setMenu in reader search tests |

## How it works now

`loadDocsCatalog` and `loadDocsSetMenu` in `src/features/docs/docs-unit-data.ts` wrap `projects.docs.catalog` and `projects.docs.setMenu` in React `cache()` so `generateMetadata` and the route page share a single request-scoped read. `loadAllDocsMenus` loads the catalog and all set menus in batches of 8; `loadHiddenDocsPageIds` uses the union of menu page IDs (plus overview keys) to exclude stubs and unpublished pages from search without fetching every unit page individually, while `placementLabelsByPageKey` maps each `pageKey` to `{ product, set }` (using the Project's name when `menu.product` is null) for the Coverage table.

On `/docs`, `DocsHubData` calls `projects.projects.list(orgId, { limit: 25 })`, loads each Project's catalog in parallel, filters to catalogs where `catalogHasPages` is true, and renders `DocsProjectBlock` for each. Inside `DocsProjectBlock`, `startHereCards` builds cards for `projectOverviewPageKey` and non-reference `projectSets`, `products` renders a card per visible product with links to its overview and sets, and `referenceCards` renders a card per reference set across the Project and its products titled `{setLabel} · {owner}`.

## Contracts added or changed

- `PROJECTS_NAVIGATION` (`@876/projects/product`): new `docs` entry in the `plan` group.
- `ProjectDocsReadiness` props: optional `placements?: Record<string, { product: string; set: string }>` replacing the `Kind` column with `Product` and `Doc set`.
- `DocsPrevNext` props: now synchronous, accepting `{ menu: DocsSetMenu; base: string; currentId: string }`.

## Decisions taken and deviations

- Reference sets on the Project itself (such as generated API reference pages before their `http-api` entity is parented under a product in Phase 17) are included in the `Reference` row titled `{setLabel} · {projectName}` and excluded from `Start here`.
- When a product has an `overviewPageKey` and an `overview` set in `product.sets`, `DocsProductPage` renders the overview set's menu in the left rail alongside the inline `DocsDetail` and `DocsToc`; when no overview set exists, the left rail displays the product name.
- Next.js guides consulted: `node_modules/next/dist/docs/01-app/01-getting-started/03-layouts-and-pages.md`, `15-route-handlers.md`, and `01-app/03-api-reference/03-file-conventions/dynamic-routes.md`.

## Verification

| Command | Result | Observed |
| ------- | ------ | -------- |
| `pnpm --filter @876/projects exec vitest run src/product` | 2 files, 8 tests passed | observed |
| `pnpm exec vitest run src/features/docs src/features/projects/docs src/components/shell` | 26 files, 159 tests passed | observed |
| `pnpm exec vitest run "src/app/(app)/docs" "src/app/(app)/projects/[projectId]/docs" "src/app/api/projects/[projectId]/docs"` | 9 files, 31 tests passed | observed |
| `pnpm exec eslint src/features/docs src/features/projects/docs "src/app/(app)/docs" "src/app/(app)/projects/[projectId]/docs"` | 0 errors, 0 warnings | observed |
| `git diff --check` | clean | observed |
| Web, API and SDK type-checks | not run (host OOM per instructions) | not run |

## Orchestrator review (attempt 1)

Two workers contributed (agy Claude Sonnet high ran out of quota mid-brief; agy2 Gemini 4 Argon high finished). Re-run by the orchestrator (observed): SDK product 8 passed; web docs, project docs, shell, hub and page routes 32 files / 180 passed; eslint clean; `git diff --check` clean. Not run: type-checks (host OOM).

Findings accepted as known gaps (not blocking):
- `loadHiddenDocsPageIds` now uses the union of the catalog's set menus, so menus and search no longer hide a page that is listed but renders empty (Phase 15 hid those); the page shows the empty state when opened. Filed as a follow-up Issue.
- The Docs sidebar entry uses the existing `forms` icon (no book or document icon exists).
