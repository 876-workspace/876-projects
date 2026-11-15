---
size: large
parent: 16-catalog
dependsOn:
  - 16a-catalog-read
scopePaths:
  - sdk/src/product/navigation.ts
  - src/components/shell
  - src/app/(app)/docs
  - src/app/(app)/projects/[projectId]/docs
  - src/features/docs
  - src/features/projects/docs
  - src/lib/clients
forbiddenPaths:
  - apps/api
  - mcp
---

# Phase 16b: Docs hub and product pages

Size: L. Worker: Gemini Flash High. Parent: `16-catalog.md`. Depends on: 16a accepted.

## Goal

A reader opens Docs from the sidebar and sees every Project they can read with its products and a Reference row; opens a product and sees its doc sets as tabs; opens a doc set and sees its menu; opens a page and sees where it sits. Proven by the web tests below.

## Confirm first (orchestrator, before launch)

- Read `node_modules/next/dist/docs/` for: dynamic segments, catch-all segments and how a static segment beside `[...key]` takes precedence; `generateMetadata`; `params` and `searchParams` as promises. Write the guide file names here.
- The icon keys the sidebar accepts (`sdk/src/product/navigation.ts` `icon`, and the icon map in `src/design-system/layout/projects-sidebar.tsx` or `src/components/shell`). Name an existing book or document icon here; add none.
- `src/components/shell/nav-config.test.ts`: what it asserts about `PROJECTS_NAVIGATION`.
- How the web lists the Projects the user can read (the loader the `/projects` page uses) and the web client for docs (`projects.docs.*` in `src/lib/clients/projects`). This brief adds `catalog` and `setMenu` there if 16a's SDK methods are not already reachable.
- Phase 16a's contracts as merged: `DocsCatalog`, `DocsSetMenu`, `placement`.

## Context

- `plans/progressive-documentation-standard/decisions/D27-docs-is-a-catalog-like-stripe.md` §Where it is shown: read it in full; it is the specification of every page below.
- Current reader: `src/app/(app)/projects/[projectId]/docs/page.tsx`, `[...key]/page.tsx`, `src/features/docs/components/docs-data.tsx` (`DocsHomeData`, `DocsNavData`, `DocsDetail`, `DocsToc`, `DocsPrevNext`, `DocsSearchResults`), `docs-shell.tsx` (`DocsShell`: left menu, centre, right column), `docs-mode-toggle.tsx` (Read and Maintain).
- Coverage table: `src/features/projects/docs/project-docs-readiness.tsx` (Phase 15).
- Labels: `guidance/agent-text.md` §6.1. Doc set labels come from `DOCS_SETS`.

## Decisions that apply

- **D27**: "Docs hub (`/docs`, a sidebar entry under Plan): one block per Project … a card per product … and a Reference row … titled with the doc set and subtitled with the product… Project Docs tab: the same block for one Project, with the search box. Product page … a tab bar of its doc sets, and its overview page rendered in place. Doc set page … the tab bar, the doc set's left menu, and a landing list of its groups… Page … the breadcrumb Docs ▸ Project ▸ product ▸ doc set, the tab bar, the doc set's left menu with the page selected."
- **D31**: Coverage gains `Product` and `Doc set`.

## Steps

1. **Sidebar.** Add to `PROJECTS_NAVIGATION`, group `plan`, directly after `projects`: `{ key: 'docs', title: 'Docs', href: '/docs', icon: <confirmed icon>, colorClassName: <one of the existing classes not used in the group>, requires: { module: 'documentation', permission: 'projects.view' } }`. Update `nav-config.test.ts`.
2. **Shared pieces** in `src/features/docs/components/`:
   - `docs-project-block.tsx`: one Project block from a `DocsCatalog`: heading (Project name, description); a `Start here` row when `projectSets` or `projectOverviewPageKey` exist (the Project's Overview, Get started and Guides as cards, linking to `sets/[setKey]` or the overview page); a grid of product cards (name, summary, and each set as a link `products/[productKey]/[setKey]`, the overview linking to `products/[productKey]`); then a `Reference` heading and one card per reference set across products, titled `{setLabel} · {productName}` (§6.1). Nothing is rendered for a Project with no visible pages.
   - `docs-product-tabs.tsx`: the tab bar for one product (Overview first, then its sets in `DOCS_SETS` order), the active tab marked with `aria-current="page"`; horizontally scrollable on narrow screens.
   - `docs-set-menu.tsx`: the left menu from a `DocsSetMenu`: group titles, then items; an item with an `anchor` links to `pageKey#anchor`; reference items show the `method` as a small badge before the title; the selected page and anchor are marked. Replaces `DocsUnitNav` and the menu part of `DocsNavData` for placed pages; delete what is no longer used.
3. **Hub** `src/app/(app)/docs/page.tsx`: load the Projects the user can read (at most 25, the order the Projects page uses), load each catalog in parallel, render a `Docs` heading, the search box when the user has exactly one Project (search is per Project), and one `docs-project-block` per Project with products. If none has products: the existing empty state with the text `Nothing here yet.`.
4. **Project Docs tab** `src/app/(app)/projects/[projectId]/docs/page.tsx`: breadcrumb and project tabs as today, the Read and Maintain toggle, the `Docs` heading with search, and that Project's block. Its own pages are reachable through `Start here` even before Phase 17 creates products.
4a. **Project sets** `…/docs/sets/[setKey]/page.tsx`: like the doc set page in step 6, for the Project's own pages (`setMenu` without `product`); its tab bar lists `projectSets`; the breadcrumb is Docs ▸ Project ▸ set. Hand-written child pages are indented by `depth`.
5. **Product page** `…/docs/products/[productKey]/page.tsx`: breadcrumb Docs ▸ Project ▸ product; product name and summary; `docs-product-tabs` with Overview active; the overview page rendered with `DocsDetail` in `DocsShell` with its table of contents; when there is no overview page, a list of the product's sets with their page counts.
6. **Doc set page** `…/docs/products/[productKey]/[setKey]/page.tsx`: breadcrumb with the set; tabs with the set active; `DocsShell` with `docs-set-menu` on the left and, in the centre, each group as a heading followed by its items (title and summary, linked). Unknown product or set: `notFound()`.
7. **Page** `…/docs/[...key]/page.tsx`: show the breadcrumb Docs ▸ Project ▸ product ▸ set (without the product part when `placement.product` is null), the product's tabs (or the Project's sets) with the set active, and `docs-set-menu` with this page selected in the left column; previous and next follow the set menu's order. A page's related entities (`DocsPageLink`) render as a `Related` list after the article, linking each to its page when it has one. `placement` is null only for pages readers cannot see; Phase 15's empty state or tombstone applies.
8. **Coverage columns.** In `project-docs-readiness.tsx`, replace `Kind` with `Product` and `Doc set`, taken from each row's page placement (add placement to the readiness rows through the catalog read on the web side, not by a new API field: load the catalog once and map page keys). Project pages show the Project's name as their product.
9. Metadata: `generateMetadata` for the hub (`Docs`), product (`{productName} · Docs`) and set (`{setLabel} · {productName}`).

## Tests

- Hub with two Projects, one with products: one block rendered; its Reference row lists `API reference · Projects API` when that product has an API reference.
- Product page: tabs list only the sets present, Overview first; the overview page renders in place.
- Set page: groups and items in the order the menu gives; an item with an anchor links to `pageKey#anchor`.
- Page with placement: the breadcrumb has four parts, the tab for its set is current, its menu item is marked current.
- A Project page (placement with no product): the breadcrumb has three parts and the Project's set tabs render.
- A page with a related link to another product's entity renders it under `Related` and keeps its own menu.
- Coverage: the `Product` and `Doc set` columns render; a Project page shows the Project's name.
- Project block: a Project with only hand-written pages renders a `Start here` row with Guides, and the Guides set page shows children indented under their parent.
- Sidebar: `Docs` appears after `Projects` only with the `documentation` module.

## Verification

```bash
pnpm --filter @876/projects exec vitest run src/product
pnpm exec vitest run src/features/docs src/features/projects/docs src/components/shell
pnpm exec eslint src/features/docs src/features/projects/docs "src/app/(app)/docs" "src/app/(app)/projects/[projectId]/docs"
```

## Report

`plans/progressive-documentation-standard/reports/16b-docs-hub-and-product-pages-report.md`.

## Confirmed by the orchestrator (2026-11-14, after 16a at `6bb5799e`)

- Next.js guides to read first: `node_modules/next/dist/docs/01-app/01-getting-started/03-layouts-and-pages.md` and `15-route-handlers.md`, plus any dynamic-segment guide you find in `01-app`. `params` and `searchParams` are promises.
- The sidebar entry shape is in `sdk/src/product/navigation.ts` (`key`, `title`, `href`, `icon`, `colorClassName`, `requires`); icons are string keys rendered by `NavIcon` in `src/design-system/layout/projects-sidebar.tsx`. Pick an existing document or book icon key from that map; add no icon. `src/components/shell/nav-config.test.ts` imports `PROJECTS_NAVIGATION` from `@876/projects/product`.
- 16a is merged as built: `DocsCatalog`, `DocsSetMenu` and `placement` in `sdk/src/types/docs-catalog.ts`; `projects.docs.catalog` and `setMenu` in the SDK.
- Carried from 16a's report: (1) hand-built `DocsPageDetail` fixtures in `src/` tests need `placement`; (2) `loadHiddenDocsPageIds` in the web reader (Phase 15) loops over unit pages per request; replace it with the union of the catalog's set menus (every reader-visible page is one menu item), keeping the "renders empty" check; (3) generated API reference pages sit in the Project's Guides until Phase 17 parents their entity.
- The Projects page has no `src/app/(app)/projects/page.tsx`; find how the app lists readable Projects with `grep -rn "projects.list\|listProjects" src --include=*.ts --include=*.tsx`.
