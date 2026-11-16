# Phase 1 report: reader mode

2026-11-16 · Claude Opus (orchestrator session, implemented in place at the owner's request) · Run `imprun_81e630ef23cb438ea4134ab3491b3a7e`, Brief `impbrf_221b572dd39b4a3b934af13e53eb28c4`.

## Summary

Docs sets, product pages, page detail and the generated views (What changed, Undecided) now open in reader mode: no Project tabs, no app breadcrumb, no Docs breadcrumb, no tab row and no Project description. One header line carries `Docs / product / set ▾`, search and, for maintainers, Maintain. Reference sets use three panes; other sets two. Hub and home cards show no page counts and no Project description. Every URL is unchanged.

## Files changed

- New `src/features/docs/components/docs-reader-header.tsx`: `DocsReaderHeader`, `DocsSetSwitcher` (native `<details>` menu, no client JavaScript).
- `docs-shell.tsx`: `reference` prop and `docsShellColumns()`; reference grid `minmax(260px,300px) | 1fr | minmax(360px,480px)` at ≥ 1280 px (`minmax(240px,280px) | 1fr` at 1024–1279 px); menu pane `overflow-x-hidden`; `data-docs-shell` and `data-panes` attributes.
- `docs-set-view.tsx`: reader header replaces breadcrumb, H1 of the owner, description and `DocsProductTabs`; the set label is the page's H1; items show `docsMenuLabel`; `canMaintain` prop.
- `docs-project-block.tsx`: no `project.description`, no page counts; Reference cards titled by set, with the product name under a product's set.
- `docs-menu-active-scroll.tsx`: finds its own menu (the shell mounts the menu twice) and skips a hidden one.
- `docs-catalog.ts`: removed the now unused `docsReferenceTitle`.
- Routes (Project frame removed, header added, `canMaintain` from `canAccess(access, 'docs.maintain')`): `docs/sets/[setKey]`, `docs/products/[productKey]`, `docs/products/[productKey]/[setKey]`, `docs/[...key]`, `docs/changes`, `docs/undecided`. Error states keep the notice only.
- Kept with the Project frame: `docs/page.tsx` (Docs home), `docs/maintain/**`, `docs/revisions/**`, the organization hub `src/app/(app)/docs/**`.
- Tests: the four docs route tests, `docs-catalog-ui.test.tsx`, `docs-hub-data.test.tsx`.

## Decisions applied

D03; D04 (Maintain link in the header only, for `docs.maintain`).

## Confirm-first answers

- Frame: no shared layout; each route rendered `ProjectBreadcrumb` and `ProjectTabs` itself (Phase 0 finding confirmed). Removed per route.
- Docs summary: **none exists** for a Project. Products have `SoftwareEntity.summary`. The Project Docs home therefore shows the name only (the block no longer shows `project.description`). **A docs summary field is needed** for the home and for a Project-owned set (follow-up, not added here).
- Sideways scroll: the menu pane had `lg:overflow-y-auto` without `overflow-x-hidden` (which makes `overflow-x` compute to `auto`), unwrapped labels and `shrink-0` method badges. Now `overflow-x-hidden` on the pane and the menu, wrapping labels (`overflow-wrap:anywhere`, two-line clamp) and no badge (Phase 3).

## How it works now

- `DocsReaderHeader`: left, `Docs` (Project Docs home) `/` product name (its page) or Project name (Docs home) `/` set switcher. The switcher lists the product's sets in `DOCS_SETS` order (`productTabs` / `projectTabs` / `placementTabs`), the current one `aria-current="page"`; with one set or none it is a plain label. Right, the search form and `Maintain` (to `/docs/maintain`) for `docs.maintain`.
- Panes: reference sets (API, SDK, CLI, MCP tools) are full width with a sticky right pane at ≥ 1280 px; at 1024–1279 px the right pane is hidden and the code panel stacks in the article (existing `xl:hidden` inline panel); below 1024 px the menu folds into the existing "Pages" disclosure. Guides and other sets keep two panes plus "On this page" at the right at ≥ 1280 px.
- The page has one `<h1>`: the set label on a set page, the product name on a product page, the page title on a page.

## Checks

| Command | Result | Status |
| ------- | ------ | ------ |
| `npx vitest run --config vitest.config.ts --maxWorkers=2 src/features/docs "src/app/(app)/projects/[projectId]/docs" src/features/projects/docs "src/app/(app)/docs"` | 35 files, 208 tests passed | observed |
| `tsc` scoped to the 19 changed web files (React and SDK types loaded) | 0 errors | observed |
| Playwright screenshot of the API reference set at 1440 px with fixture data | No browser is installed on this host (`playwright` Chromium absent) and the rules forbid installs | could not run here; moved to Phase 10 |
| Full web typecheck | out of memory on this host | could not run here |

New or rewritten tests: page detail in reader mode (no Project tabs or breadcrumb markers, header links, switcher with the current set, Maintain link, menu item current); Maintain hidden without `docs.maintain`; three panes for a reference page, two for a guide; set view without Project H1, description, breadcrumb or tab row, one header; Project set with a plain label; product page header with Overview current; product set list without counts; hub Reference cards without the owner in the title and without counts or Project description.

## Deviations

- **Mobile drawer.** Below 1024 px the menu stays the existing "Pages" disclosure above the article instead of a drawer opened from the header. Phase 10 checks it at 768 and 390 px.
- **Sticky offset.** The header is not sticky, so the right pane sticks at `top-4`, not "at the header's height".
- **Generated views** (What changed, Undecided) show `Docs / Project / What changed` with no switcher; they now load the catalog for the Project name.
- **`docsReferenceTitle`** in `docs-catalog.ts` (not on the brief's list) was removed because nothing uses it any more.

## Left for other phases

- Docs summary field for Projects (new Issue).
- Phase 4: render the virtual anchors; Phase 10: screenshots at five widths, including this phase's 1440 px API reference shot.
