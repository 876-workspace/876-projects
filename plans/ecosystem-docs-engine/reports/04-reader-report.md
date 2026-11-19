# Phase 4 Report: Reader — scroll-spy, continuous reference mode, code panel follows the active section, deep links

- Brief: `plans/ecosystem-docs-engine/briefs/04-reader.md` (including Continuation 2026-11-19)
- Binding spec: `plans/ecosystem-docs-engine/research/docs-engine-spec.md` §5
- Repository: `/root/projects/876-projects`
- Branch: `feature/ecosystem-docs-engine`
- Date: 2026-11-19

## Outcome

Completed Phase 4 (`04-reader.md`) inside the owned UI and docs route paths (`src/features/docs/**` and `src/app/**/docs/**`). Audited all pre-existing uncommitted work left by the interrupted Opus attempt, confirmed nothing was lost in the `DocsDetail` extraction out of `docs-data.tsx`, fixed the unfinished re-exports and edge-case bugs, and finished every requirement of Spec §5:

- Unified scroll-spy (`DocsScrollContext`) with `rootMargin: "-88px 0px -65% 0px"`, `threshold: [0, 0.25]`, topmost intersecting picker with nested leaf preference, `96 px` gap fallback, `24 px` top-of-page rule, and `700 ms` click lock respecting `prefers-reduced-motion`.
- Active `aria-current="location"` on right-hand `DocsToc` and narrow `DocsMobileSections` (SSR defaults to the first section without JS) and active `aria-current="page"` + `scrollIntoView({ block: 'nearest' })` on `DocsSetMenuNav`.
- Continuous reference mode (`set.reference === true`) with a flat deduplicated page manifest, 3-section SSR window `[target, next_1, next_2]`, `GET /api/projects/:projectId/docs/fragment?keys=<k1,k2>` route, `600 px` top/bottom `IntersectionObserver` sentinels, `overflow-anchor` + explicit `scrollHeight` delta prepend anchoring, virtualization collapsing sections `>20` away above `40` loaded sections, and `DocsOperationStream` capping initial hydrated cards on large single-page `openapi`/`mcp-tool-registry` snapshots.
- Unified shell-owned sticky `DocsFollowingCodePanel` in `DocsShell` (`xl:`) with `transition-opacity duration-150`, language tab persistence (`localStorage['docs.codeLanguage']` + `?lang=` via `replaceState`), empty-section clearing (zero stale/fabricated snippets), and removal of the duplicate inner `xl:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]` code columns in `docs-reference.tsx`.
- URL rules (`replaceState` with preserved search params on passive scroll, `pushState` + smooth scroll on in-window sidebar clicks, native `<Link>` navigation outside window, `popstate` back/forward, deep-link `#anchor` landing without clobbering the hash, dynamic `DocsPageActions` `followActive` support).

All 29 test files in `src/features/docs` (207 tests), all 13 route/API test files in `src/app/**/docs/**` (58 tests), ESLint across all 23 touched files (0 errors, 0 warnings), and `NODE_OPTIONS="--max-old-space-size=3584" pnpm tsc --noEmit -p .` (0 errors) pass.

## Work performed

1. **Audited and restored the interrupted Opus refactor:**
   - Diffed `src/features/docs` line-by-line against `HEAD`. Confirmed all 354 lines of `DocsDetail`, `DocsSectionHeading`, `DocsProse`, `DocsTitle`, `DocsTombstone`, and `DocsHowItsBuilt` deleted from `docs-data.tsx` had been faithfully moved into `docs-detail.tsx`.
   - Re-exported `DocsDetail` from `docs-data.tsx`, cleaned up leftover unused imports, and re-exported `docsFeatureKeys` and `type DocsFeatureLinkField` from `docs-feature-data.ts` so existing callers (`[...key]/page.tsx` and tests) compile without breaking client safety of `docs-feature-links.tsx`.
2. **Hardened `DocsScrollContext` (`docs-scroll-context.tsx`):**
   - Replaced render-time ref reads/writes with React state (`sections`) and separate `register` / `unregister` callbacks with structural metadata comparison (`sameMeta` / `sameExamples`) to prevent re-render loops when generated operations pass fresh `examples` arrays and satisfy React 19 `react-hooks/refs`.
   - Made visibility filtering jsdom-safe (`isVisibleSection` excludes `[hidden]` and closed `<details>` and checks `getClientRects().length > 0` only when layout is active).
   - Fixed `requestAnimationFrame` scheduling (`scheduled` flag) and cleaned up `lockTimer` on unmount / re-hold; prevented short-page snapback when `scrollY` did not change during the lock.
   - Restricted the initial-mount 700 ms lock to actual `#hash` deep links so normal page loads respond immediately to scrolling, and skipped initial URL `replaceState` for the landed section so `#hash` deep links are never clobbered on mount.
   - Added `markdown` / `markdownHref` metadata + `activeMarkdownFor`, `holdActive`, and `registerExpander` (allowing `DocsOperationStream` to expand deferred operation cards on deep link or sidebar jump).
3. **Wired scroll-spy navigation targets:**
   - Added `docs-toc.tsx` (`DocsTocNav`, `DocsTocList`) with `aria-current="location"`, first-item SSR default (works without JS), ancestor resolution for child headings, and 700 ms click-lock jumping. Wired `DocsToc` in `docs-data.tsx` and `DocsMobileSections` in `docs-mobile.tsx` to use it.
   - Converted `DocsSetMenuNav` (`docs-set-menu.tsx`) to `'use client'` so continuous mode tracks `activeSection.canonicalHref`, highlights `aria-current="page"`, updates `DocsMenuActiveScroll` (`docs-menu-active-scroll.tsx`) via `activeKey` to auto-scroll with `scrollIntoView({ block: 'nearest' })`, intercepts in-window clicks for instant smooth scroll + `pushState`, and leaves out-of-window clicks to Next.js `<Link>` SSR navigation.
   - Added optional `followActive` mode on `DocsPageActions` (`docs-page-actions.tsx`) so "Copy as Markdown" and "View as Markdown" follow the active continuous section.
4. **Fixed duplicate inline code column and unified `DocsCodePanel`:**
   - Removed the duplicate inner `xl:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]` grids in `docs-reference.tsx` for both `mcp-tool-registry` and `openapi`, deleted replaced `ReferenceExamples`, and wrapped `mcp-tool-registry` tools and `openapi` introduction/authentication/operations in `DocsScrollSection` registering their `DocsPanelExample[]` (`[]` for intro/auth so previous operation code clears) and `#anchor` `canonicalHref`.
   - Kept per-section stacked `<DocsCodePanel>` inside `xl:hidden` `[data-column="right"]` containers for viewports `< 1280px` (Spec §5.3.2).
   - Exported `buildMcpToolExamples`, `buildOpenApiOperationExamples`, `docsGeneratedCodeExamples`, `hasGeneratedCodeExamples`, and `docsPagePanelExamples` so SSR renders the first operation's/tool's examples in `DocsShell`'s `aside` without JS.
   - Added `DocsOperationStream` (`docs-operation-stream.tsx`) capping initial hydrated cards at 12 for large single-page `openapi`/`mcp-tool-registry` snapshots, streaming batches of 12 on a `600 px` bottom sentinel, and revealing `#anchor` + 2 adjacent cards immediately on deep link or sidebar jump.
   - Switched `DocsPageAside` in `docs-data.tsx` to `<DocsFollowingCodePanel fallback={examples} />` with `transition-opacity duration-150 motion-reduce:transition-none`.
5. **Implemented continuous reference mode and fragment API:**
   - Added pure manifest/window/batch/virtualization helpers in `src/features/docs/docs-continuous.ts`.
   - Added `src/app/api/projects/[projectId]/docs/fragment/route.ts` enforcing `projects.view`, validating `keys` (1–6 unique keys), fetching via `projects.docs.pageByKey` with `request.signal`, omitting archived/hidden/404 pages, and returning canonical `apiJson({ items })` (`{ data: { items: [{ pageKey, detail, view, examples }] }, error: null }`).
   - Added `DocsContinuousReader` (`docs-continuous-reader.tsx`) rendering `[data-type="multi-page-reference"]`, `data-section-key` sections, single `<h1>` on target / `<h2>` on adjacent pages, unprefixed block ids on target / prefixed ids on adjacent pages, `600 px` top/bottom sentinels fetching `/api/projects/:projectId/docs/fragment`, `overflow-anchor: auto` + `useLayoutEffect` `scrollHeight` delta prepend anchoring, and `ResizeObserver`-measured fixed-height placeholders for sections `>20` away above `40` loaded sections.
   - Updated `src/app/(app)/projects/[projectId]/docs/[...key]/page.tsx` (wrapping `DocsShell` with `DocsScrollProvider`, SSR-loading the `[target, next_1, next_2]` window for `set.reference === true`, deduplicating fetched neighbors, mounting `DocsPageAside` on continuous/generated pages) and `src/app/(app)/projects/[projectId]/docs/products/[productKey]/page.tsx` (wrapping `DocsShell` with `DocsScrollProvider`).
6. **Added comprehensive tests:**
   - `docs-scroll-context.test.tsx`, `docs-continuous-reader.test.tsx`, `fragment/route.test.ts`, and continuous/scroll-spy/metadata tests in `[...key]/page.test.tsx`.

## Changes

### Modified files
- `src/features/docs/docs-feature-data.ts`: Re-exported `docsFeatureKeys` and `type DocsFeatureLinkField` from `./components/docs-feature-links.js`.
- `src/features/docs/components/docs-feature-links.tsx`: Hosts client-safe `DocsFeatureLinkField` and `docsFeatureKeys` (no server-only runtime imports).
- `src/features/docs/components/docs-code-panel.tsx`: Added `?lang=` URL sync (`writeUrlLanguage`, `useUrlLanguage` with `replaceState`), `DocsFollowingCodePanel` with `transition-opacity duration-150 motion-reduce:transition-none` and empty-section placeholder.
- `src/features/docs/components/docs-data.tsx`: Re-exported `DocsDetail` from `./docs-detail.js`, removed leftover unused imports, added `docsPagePanelExamples`, wired `DocsPageAside` to `DocsFollowingCodePanel` and `DocsToc` to `DocsTocNav`.
- `src/features/docs/components/docs-menu-active-scroll.tsx`: Added `activeKey` prop so active left-menu items auto-scroll (`scrollIntoView({ block: 'nearest' })`) both on load and as active section changes.
- `src/features/docs/components/docs-mobile.tsx`: Reused `DocsTocList` inside the narrow "On this page" disclosure (`aria-current="location"`, click-lock jump, auto-close `<details>` on click).
- `src/features/docs/components/docs-page-actions.tsx`: Added optional `followActive` prop reading `activeMarkdownFor` from `DocsScrollContext`.
- `src/features/docs/components/docs-reference.tsx`: Removed duplicate `xl:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]` inline right columns for `mcp-tool-registry` and `openapi`, deleted replaced `ReferenceExamples`, added `DocsScrollSection` registration + `xl:hidden` stacked `DocsCodePanel` + `DocsOperationStream`, exported `buildMcpToolExamples`, `buildOpenApiOperationExamples`, `docsGeneratedCodeExamples`, and `hasGeneratedCodeExamples`, and added `pageHref` / `idPrefix` props + browser-safe `typeof process` guard in `storybookBaseUrl`.
- `src/features/docs/components/docs-set-menu.tsx`: Converted to `'use client'`, tracks continuous active section (`aria-current="page"`), passes `activeKey` to `DocsMenuActiveScroll`, intercepts in-window clicks with `jumpTo(..., 'push')`, and delegates out-of-window clicks to Next.js `<Link>`.
- `src/features/docs/components/docs-units.test.tsx`: Cleared `?lang=` in `afterEach` and before the fresh-page disabled-localStorage fallback check so `?lang=` URL sync does not leak into that assertion.
- `src/app/(app)/projects/[projectId]/docs/[...key]/page.tsx`: Wrapped `DocsShell` with `DocsScrollProvider`, added 3-section SSR window `[target, next_1, next_2]` + `DocsContinuousReader` for `set.reference === true`, and unified `aside` mounting for continuous and generated code pages.
- `src/app/(app)/projects/[projectId]/docs/[...key]/page.test.tsx`: Added tests for 3-section continuous SSR window, standalone `generateMetadata`, and SSR `aria-current="location"` on guide TOCs.
- `src/app/(app)/projects/[projectId]/docs/products/[productKey]/page.tsx`: Wrapped `DocsShell` with `DocsScrollProvider` when rendering a product overview page.

### New files
- `src/features/docs/docs-continuous.ts`: Pure manifest, 3-section windowing, batching, id-prefixing, and virtualization helpers.
- `src/features/docs/components/docs-scroll-context.tsx`: `DocsScrollProvider`, `DocsScrollSection`, `useDocsScroll`, and pure scroll-spy/URL/example helpers.
- `src/features/docs/components/docs-detail.tsx`: Client-safe `DocsDetail` extracted from `docs-data.tsx` with `continuous?: { idPrefix: string; isPrimary?: boolean }` support.
- `src/features/docs/components/docs-toc.tsx`: Scroll-spy `DocsTocNav` and `DocsTocList`.
- `src/features/docs/components/docs-operation-stream.tsx`: Client streaming wrapper for large single-page `openapi` and `mcp-tool-registry` snapshots.
- `src/features/docs/components/docs-continuous-reader.tsx`: Continuous reference reader with `600 px` sentinels, `/fragment` fetches, prepend scroll anchoring, and virtualization placeholders.
- `src/app/api/projects/[projectId]/docs/fragment/route.ts`: Authenticated `GET /api/projects/:projectId/docs/fragment?keys=<k1,k2>` handler.
- `src/features/docs/components/docs-scroll-context.test.tsx`: Unit and component tests for scroll-spy picker, 700 ms click lock, reduced motion, TOC SSR/highlighting, continuous URL/history rules, deep-link landing, code panel switching, and unified `DocsReference` right column.
- `src/features/docs/components/docs-continuous-reader.test.tsx`: Unit and component tests for continuous helpers, 3-section window rendering, bottom fetch, top prepend scroll anchoring, `>40` virtualization cap, and `DocsOperationStream`.
- `src/app/api/projects/[projectId]/docs/fragment/route.test.ts`: Unit tests for fragment API auth, key validation, batch loading, and archived/hidden/missing omission.

## Pre-existing edits kept/changed/removed

From the interrupted Opus attempt in `src/features/docs`:
- **`src/features/docs/components/docs-feature-links.tsx` — kept:** Kept the moved `DocsFeatureLinkField` type and `docsFeatureKeys` helper unchanged.
- **`src/features/docs/docs-feature-data.ts` — changed:** Kept the removal of the duplicate local definitions and import from `./components/docs-feature-links.js`; added re-exports (`export { docsFeatureKeys, type DocsFeatureLinkField }`) so existing server/test callers keep compiling.
- **`src/features/docs/components/docs-code-panel.tsx` — changed:** Kept `writeUrlLanguage`, `useUrlLanguage`, `?lang=` preference, and `DocsFollowingCodePanel`; added `transition-opacity` / `motion-reduce:transition-none` on `DocsFollowingCodePanel` to match Spec §5.3.1.
- **`src/features/docs/components/docs-detail.tsx` — changed:** Kept the entire extracted `DocsDetail` implementation (verified 0 lines of behaviour lost from `docs-data.tsx`); added `isPrimary?: boolean` to `continuous` so non-primary continuous pages render `<h2>` (single `<h1>` per document) and forwarded `idPrefix` to `DocsProse`.
- **`src/features/docs/components/docs-data.tsx` — changed:** Kept the 367-line extraction moved into `docs-detail.tsx` and `docs-toc.tsx` (nothing dropped); added `export { DocsDetail } from './docs-detail.js'`, deleted leftover unused imports, added `docsPagePanelExamples`, and wired `DocsPageAside` and `DocsToc` to the new client components.
- **`src/features/docs/components/docs-scroll-context.tsx` — changed:** Kept all Spec §5.1 constants and pure picker/URL helpers; refactored `DocsScrollProvider` and `DocsScrollSection` to eliminate render-time ref access (`react-hooks/refs`), prevent infinite re-registration loops on fresh `examples` arrays, fix synchronous `requestAnimationFrame` scheduling, avoid locking scroll-spy on plain (non-hash) page loads, preserve deep-link `#hash` on mount, preserve query params on `pushState` jumps, clean up lock timers, and add `unregister`, `holdActive`, `registerExpander`, and `markdown`/`markdownHref` metadata.
- **Removed:** No pre-existing files were deleted; inside `docs-reference.tsx`, the replaced `ReferenceExamples` helper (superseded by unified `DocsCodePanel`) was removed per shared rule #10.

## Decisions taken

- **`[inferred]` leaf-over-parent scroll-spy picker (`docs-scroll-context.tsx`, Spec §5.1):** When both a parent section (e.g., a continuous page) and one of its nested child sections (e.g., an OpenAPI operation or MCP tool) are intersecting, `pickActiveSection` excludes any intersecting section that contains another intersecting section and picks the topmost intersecting leaf. Without this, an enclosing page section whose top is above the viewport (`top < 0`) would always beat its nested operations for topmost `getBoundingClientRect().top`.
- **`[inferred]` single-page generated snapshot cap (`DocsOperationStream`, Spec §5.2):** Chose `INITIAL_OPERATION_WINDOW = 12` cards with `OPERATION_BATCH_SIZE = 12` revealed via `600 px` bottom sentinel and immediate expansion to `targetIndex + 3` for deep-linked `#anchor` or sidebar jumps. Snapshots with `<= 12` operations/tools render in full with zero sentinel overhead.
- **`[inferred]` continuous virtualization DOM cap (`docs-continuous.ts`, Spec §5.2):** Implemented the spec's `CONTINUOUS_VIRTUALIZE_THRESHOLD = 40` and `CONTINUOUS_KEEP_RADIUS = 20` with `ResizeObserver`-measured section heights and `CONTINUOUS_DEFAULT_PLACEHOLDER_HEIGHT = 480` px fallback.
- **Fragment API contract & batch size (`fragment/route.ts`, Spec §5.2):** Used `CONTINUOUS_FETCH_BATCH = 2` pages per sentinel load and capped `GET /api/projects/:projectId/docs/fragment` at `CONTINUOUS_FRAGMENT_MAX_KEYS = 6` keys per request, returning the standard 876 `apiJson` envelope `{ data: { items: [{ pageKey, detail, view, examples }] }, error: null }`.
- **Single `<h1>` accessibility in continuous mode:** Target page keeps `<h1>` and unprefixed block ids (`#parameters`, etc.) so deep links work unchanged; adjacent pages in continuous mode render `<h2>` with identical visual typography and prefixed block ids (`<key>--<blockId>`) so DOM ids never collide.
- **Phase boundaries (`?view=built` toggle & `llms.txt`):** Per `plan.md` §4 and `D04`, the four-layer `"Using it / How it's built"` toggle (`?view=built`) belongs to Phase 5 (requires `DOCS_SETS` layer metadata in `sdk/src/docs-templates.ts`) and `llms.txt` belongs to Phase 6. `continuousSectionHref` already preserves arbitrary query parameters (`?lang=`, future `?view=built`) across `replaceState` and `pushState`.

## Verification

| Command | Result | Observed |
|---|---|---|
| `pnpm eslint src/features/docs/docs-continuous.ts src/features/docs/docs-feature-data.ts src/features/docs/components/docs-scroll-context.tsx src/features/docs/components/docs-scroll-context.test.tsx src/features/docs/components/docs-continuous-reader.tsx src/features/docs/components/docs-continuous-reader.test.tsx src/features/docs/components/docs-operation-stream.tsx src/features/docs/components/docs-toc.tsx src/features/docs/components/docs-mobile.tsx src/features/docs/components/docs-page-actions.tsx src/features/docs/components/docs-menu-active-scroll.tsx src/features/docs/components/docs-set-menu.tsx src/features/docs/components/docs-code-panel.tsx src/features/docs/components/docs-detail.tsx src/features/docs/components/docs-data.tsx src/features/docs/components/docs-reference.tsx src/features/docs/components/docs-feature-links.tsx src/features/docs/components/docs-units.test.tsx src/app/api/projects/[projectId]/docs/fragment/route.ts src/app/api/projects/[projectId]/docs/fragment/route.test.ts src/app/(app)/projects/[projectId]/docs/[...key]/page.tsx src/app/(app)/projects/[projectId]/docs/[...key]/page.test.tsx src/app/(app)/projects/[projectId]/docs/products/[productKey]/page.tsx` | Pass (exit 0) | 0 errors, 0 warnings across all 23 touched/created files |
| `pnpm vitest run src/features/docs` | Pass (exit 0) | 29 test files passed (29), 207 tests passed (207) |
| `pnpm vitest run src/app/(app)/projects/[projectId]/docs src/app/api/projects/[projectId]/docs` | Pass (exit 0) | 13 test files passed (13), 58 tests passed (58) |
| `pnpm tsc --noEmit -p .` | OOM (exit 1, default 2 GB heap) | Node hit default 2041 MB V8 heap limit (`FATAL ERROR: Ineffective mark-compacts near heap limit`) before emitting diagnostics |
| `NODE_OPTIONS="--max-old-space-size=3584" pnpm tsc --noEmit -p .` | Pass (exit 0) | 0 errors across the entire web project (0 new errors, 0 pre-existing errors) |
| `fleet-reap` | Pass (exit 0) | No stale tmux sessions, hung agents, or orphaned MCP servers; reports `hz-main disk / at 90% (limit 85%)` |
| `next build` | Not run | Forbidden on hz-main per `00-shared-rules.md` (disk/heap constraint) |

## Out-of-scope edits

None. All edits are strictly within `src/features/docs/**`, `src/app/(app)/projects/[projectId]/docs/**`, `src/app/api/projects/[projectId]/docs/fragment/**`, and this report at `plans/ecosystem-docs-engine/reports/04-reader-report.md`. Did not touch `apps/api/**`, `cli/**`, `sdk/**`, `plans/mcp-tool-surface/**`, or `scripts/agent-tools/fleet-reap.sh`. Did not commit, push, switch branches, stash, reset, or checkout any files.

## Not done

- No 876 Projects MCP session calls (`projects_context`, `projects_session`, `execution.report`), as instructed (PROJ-265).
- No `next build` on hz-main (forbidden by shared rules) and no live browser run (deferred to Phase 8 parity/browser proof).
- `"Using it / How it's built"` layer toggle (`?view=built`) and `llms.txt` belong to Phases 5 and 6 per `plan.md` §4 / `D04`.

## Notes for the orchestrator

- **Disk pressure on `hz-main`:** `fleet-reap` reports `/` at **90%** (limit 85%, ~8.1 GB free) with no stale workers to reap; avoid running `next build` on hz-main before freeing space or run builds on `foxy-boxy`.
- **`tsc --noEmit -p .` heap:** On this repo, bare `pnpm tsc --noEmit -p .` exceeds Node's default 2 GB heap; running with `NODE_OPTIONS="--max-old-space-size=3584"` completes cleanly with 0 errors.
- **RSC boundary check:** Verified zero function props cross any Server-to-Client boundary and zero `server-only` or `@/lib/clients/projects` imports exist in `DocsContinuousReader`'s client dependency graph (`docs-detail.tsx`, `docs-reference.tsx`, `docs-feature-links.tsx`, etc.).
- **Phase 5 handoff:** `DocsScrollContext`'s `continuousSectionHref` already preserves `?view=built` alongside `?lang=` on `replaceState`/`pushState`, and `DocsDetail`/`DocsReference` can accept Markdoc tag renderers in Phase 5 without restructuring the scroll-spy or continuous reader shell.


## Fix pass 1

Addressed every finding F01–F09 from `plans/ecosystem-docs-engine/reports/04-review.md`.

### Findings addressed

- **F01 (major) — Bounded continuous reader re-renders:**
  - `src/features/docs/components/docs-continuous-reader.tsx:48-127`, `:192-198`, `:438-464`: Extracted the per-page render body into `React.memo` component `ContinuousPage` in the same file, computing `unit`, `continuous` (`{ idPrefix, isPrimary }`), `pageExamples`, `sectionId`, and `canonicalHref` inside `useMemo`, binding the node ref with `useCallback` via a stable parent `registerNode(pageKey, node)` callback, and passing primitive `collapsed` and `placeholderHeight` props from `DocsContinuousReader` (omitting `markdown`/`markdownHref`/`projectId` on `ContinuousPage` following F07's dead-code removal).
  - `src/features/docs/components/docs-continuous-reader.test.tsx:449-542`: Added a 3-page continuous reader test spying on `docsPageView.buildDocsPageView`, triggering two active-section transitions (`api/op-0` -> `api/op-1` -> `api/op-2`), and asserting `buildDocsPageView` is not called again after initial mount.
- **F02 (major) — Continuous mode OpenAPI intro/auth `#hash` matches DOM id:**
  - `src/features/docs/components/docs-reference.tsx:1008`, `:1036`: Changed `canonicalHref` for OpenAPI `introduction` and `authentication` `DocsScrollSection`s to `${pageHref}#${introId}` and `${pageHref}#${authId}`.
  - `src/features/docs/components/docs-continuous-reader.test.tsx:544-642`: Added a non-primary OpenAPI page test asserting the intro and auth `<section>` DOM `id`s equal the `#hash` of their registered `canonicalHref`s.
- **F03 (minor) — Prefixed block anchor resolution in `jumpTo`:**
  - `src/features/docs/components/docs-scroll-context.tsx:14`, `:417-430`, `:457`: Imported `continuousIdPrefix`, derived the page's prefix from `page.element.dataset.sectionKey` (`continuousIdPrefix(pageKey, false)`), tried `document.getElementById(prefix + anchor)` (verified inside `page.element`) before falling back to the unprefixed `document.getElementById(anchor)` (only when contained by `page.element`, preventing matches against the primary page).
  - `src/features/docs/components/docs-scroll-context.test.tsx:511-568`: Added a test asserting `jumpTo({ href: '.../projects-api/goals#parameters' }, 'push')` scrolls to `#projects-api-goals--parameters` rather than the primary page's `#parameters`.
- **F04 (minor) — `panelExamplesFor` ancestor-only walk:**
  - `src/features/docs/components/docs-scroll-context.tsx:89-109`: Updated `panelExamplesFor` to return the active section's own `examples` if present, then walk earlier sections keeping strictly decreasing ancestor depths (`candidate.depth < maxAncestorDepth`) so sibling or prior deeper operation examples never bleed onto a later section.
  - `src/features/docs/components/docs-scroll-context.test.tsx:969-981`: Added the test with `[block d2 (undefined), op d3 (examples), extras d2 (undefined)]` and active `extras` asserting `{ sourceId: null, examples: fallback }`.
- **F05 (minor) — Inferred leaf-over-parent picker decision & test:**
  - `plans/ecosystem-docs-engine/reports/04-reader-report.md:92`: Recorded the `[inferred]` leaf-over-parent `pickActiveSection` rule under `## Decisions taken`.
  - `src/features/docs/components/docs-scroll-context.test.tsx:189-195`: Added a focused `pickActiveSection` test with intersecting parent (`top: 20`) and child (`top: 60`) asserting the child wins.
- **F06 (minor) — Continuous mode bottom blocks & `DocsPrevNext`:**
  - `src/features/docs/components/docs-about-page.tsx:29-39`, `:66`: Added optional `label = 'About this page'` prop.
  - `src/app/(app)/projects/[projectId]/docs/[...key]/page.tsx:262-349`: When `continuous` is true, omitted `DocsPrevNext` (`null`) and moved `DocsEntityRelations`, `DocsAboutPage`, `DocsSources`, `DocsWhyData`, and `DocsPageProvenanceData` into a collapsed `<footer>` `<details>` labelled `About ${detail.page.title}`. Non-continuous pages keep the original layout.
  - `src/app/(app)/projects/[projectId]/docs/[...key]/page.test.tsx:228`, `:376-442`, `:654-662`: Updated tests to verify `DocsPrevNext` on non-continuous sets, its absence in continuous mode, and the collapsed target-titled footer (`About Billing guide` / `About The Issue object`).
- **F07 (minor) — Removed dead `DocsPageActions.followActive`:**
  - Chose deletion because every page inside `DocsContinuousReader` renders its own `DocsDetail` + per-section `DocsPageActions` beside its heading.
  - `src/features/docs/components/docs-page-actions.tsx:8-56`: Deleted `followActive`, `activeMarkdownFor`, and `useDocsScroll` import.
  - `src/features/docs/components/docs-scroll-context.tsx:27-38`, `:196-205`, `:678-702`: Deleted unused `activeMarkdownFor` and unused `markdown`/`markdownHref` metadata fields on `DocsScrollSectionMeta` / `DocsScrollSection`.
  - `src/features/docs/components/docs-continuous-reader.tsx`: Removed unused `docsPageMarkdown` import and per-section `markdown`/`markdownHref` props.
  - `src/features/docs/components/docs-scroll-context.test.tsx:390-441`: Removed `followActive` test usage.
- **F08 (minor) — Resource leaks & race conditions:**
  - `src/features/docs/components/docs-continuous-reader.tsx:186`, `:209-215`, `:240-241`, `:278`: Replaced single `abortRef` with `controllersRef = useRef(new Set<AbortController>())`, adding each controller on start, deleting in `finally`, and aborting all active controllers on unmount.
  - `src/features/docs/components/docs-continuous-reader.tsx:181-185`, `:254-258`, `:289-299`: Stored `startIndex` on `pendingPrependRef`, skipped compensation when `startIndex === pending.startIndex`, and keyed the prepend `useLayoutEffect` on `[startIndex]`.
  - `src/features/docs/components/docs-page-actions.tsx:17-29`, `:37-46`: Held the copy-reset timeout id in `resetTimerRef` (with `mountedRef` guard) and cleared it on unmount and before re-scheduling; pinned with test in `src/features/docs/components/docs-scroll-context.test.tsx:983-1006`.
  - `src/features/docs/components/docs-scroll-context.tsx:522`, `:556`: Cleared `intersecting.current` (`intersectingSet.clear()`) inside the IntersectionObserver effect cleanup.
- **F09 (minor) — Pre-existing edits coverage in report:**
  - `plans/ecosystem-docs-engine/reports/04-reader-report.md:79-88`: Confirmed `## Pre-existing edits kept/changed/removed` covers `docs-code-panel.tsx` (kept, `?lang=` added), `docs-data.tsx` (updated line 86 to explicitly note the 367 lines moved to `docs-detail.tsx` and `docs-toc.tsx`, nothing dropped), `docs-feature-links.tsx` and `docs-feature-data.ts` (key helpers moved, re-exported), and `docs-scroll-context.tsx` (kept, extended).

### Verification (Fix pass 1)

| Command | Result | Observed |
|---|---|---|
| `pnpm vitest run src/features/docs` | Pass (exit 0) | 29 test files passed (29), 213 tests passed (213) |
| `pnpm vitest run 'src/app/(app)/projects/[projectId]/docs' 'src/app/api/projects/[projectId]/docs'` | Pass (exit 0) | 13 test files passed (13), 58 tests passed (58) |
| `pnpm eslint src/features/docs/components/docs-continuous-reader.tsx src/features/docs/components/docs-continuous-reader.test.tsx src/features/docs/components/docs-reference.tsx src/features/docs/components/docs-scroll-context.tsx src/features/docs/components/docs-scroll-context.test.tsx src/features/docs/components/docs-page-actions.tsx src/features/docs/components/docs-about-page.tsx 'src/app/(app)/projects/[projectId]/docs/[...key]/page.tsx' 'src/app/(app)/projects/[projectId]/docs/[...key]/page.test.tsx'` | Pass (exit 0) | 0 errors, 0 warnings across all 9 files modified in Fix pass 1 |
| `NODE_OPTIONS="--max-old-space-size=3584" pnpm tsc --noEmit -p .` | Pass (exit 0) | 0 errors across the entire web project |
| `fleet-reap` | Pass (exit 0) | No stale tmux sessions, hung agents, or orphaned MCP servers; reports `hz-main disk / at 89% (limit 85%)` |
| `next build` | Not run | Forbidden on hz-main per `00-shared-rules.md` |
