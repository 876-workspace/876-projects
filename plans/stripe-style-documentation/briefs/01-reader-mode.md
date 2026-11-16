# Phase 1: Reader mode

Decisions: D03 (all), D04 (the Maintain link in the header only). Read `research/code-map.md` §1–4.

## Goal

Docs read like a documentation site, not a Project tab:

- one header line, with no Project tabs, no app breadcrumb and no project description, on every docs set and page;
- a compact doc-set switcher;
- two panes for guides and three for references;
- hub cards with a one-line description.

## Phase 0 findings

- No shared layout exists: each page under `src/app/(app)/projects/[projectId]/` renders `ProjectBreadcrumb` and `ProjectTabs` itself (`_components/project-breadcrumb.tsx`, `_components/project-tabs.tsx`).
- Reader routes to change: `docs/sets/[setKey]/page.tsx`, `docs/[...key]/page.tsx`, `docs/products/[productKey]/page.tsx`, `docs/products/[productKey]/[setKey]/page.tsx`, `docs/changes/page.tsx`, `docs/undecided/page.tsx`.
- Keep the Project frame on: `docs/page.tsx` (Project Docs home), `docs/maintain/**`, `docs/revisions/**`, and the org hub `src/app/(app)/docs/**`.
- `integration.json` has no `servers` (affects Phase 4, not you).

## Confirm first (check these yourself)

- Which route files and layouts render `ProjectBreadcrumb`, `ProjectTabs`, `DocsBreadcrumb` and `DocsProductTabs` (code map §1).
- Whether a docs summary exists for a Project or product (code map §2). If none exists, the Project Docs home shows the name only. Do not add a field in this phase. Report that one is needed.
- Why the menu scrolls sideways (code map §3).

## Owns

`src/app/(app)/projects/[projectId]/docs/**` route and layout files (not `maintain/**`), `src/features/docs/components/docs-shell.tsx`, `docs-set-view.tsx`, `docs-breadcrumb.tsx`, `docs-product-tabs.tsx`, `docs-project-block.tsx`, `docs-hub-data.tsx`, a new `docs-reader-header.tsx`, and their tests.

## Steps

1. **Reader layout.** Add a reader layout for doc sets, product sets, page detail and generated views (changes, undecided) that renders no `ProjectTabs` and no `ProjectBreadcrumb`. The Project Docs home (`/docs` under the Project) and the organization hub keep the Project frame.
2. **`DocsReaderHeader`.** One line:
   - left: `Docs` (link to the Project's Docs home), `/`, the product name (or the Project name when the set belongs to the Project), `/`, a set switcher button showing the current set's label with a chevron;
   - right: Search docs, then `Maintain` for viewers with `docs.maintain` (reuse the existing permission check the Maintain toggle uses).
   - The switcher opens a menu of the product's sets (from the catalog the page already loads), in `DOCS_SETS` order.
3. **Remove the set view's H1, description and `DocsProductTabs`.** On the Project Docs home, show the Project name and its docs summary if one exists. Never `project.description`.
4. **`DocsShell` panes.**
   - Reference sets (API, SDK, CLI, MCP tools): grid `minmax(260px,300px) | minmax(0,1fr) | minmax(360px,480px)` at ≥ 1280 px. The right pane is sticky at the header's height.
   - Guides, Knowledge base, Overview, Configuration, Changelog, For maintainers: two panes, with "On this page" at the right at ≥ 1280 px if it already exists.
   - At 1024–1279 px the code pane stacks under each operation. Below 768 px the menu is a drawer opened from the header.
   - The left pane scrolls on its own and never sideways: `overflow-x: hidden`, wrapping labels.
5. **Hub and home cards.** Remove page counts. Show the set or product's one-line description from the catalog, or nothing. Remove the repeated product name from Reference row cards when the block already names the product.
6. **URLs.** Every existing URL resolves to the same page.

## Tests

- Component tests for `DocsReaderHeader` (maintainer and reader), the set view (no description, no tabs) and the shell (pane count per set).
- Route tests that the reader routes do not render `ProjectTabs`.
- Run with the web package's vitest command from the code map §22, scoped to `src/features/docs` and the docs routes.
- Browser checks happen in Phase 10, but take one screenshot of the API reference set at 1440 px with the fleet fixture and attach it to your report.

## Done when

Plan §6, Phase 1 row.
