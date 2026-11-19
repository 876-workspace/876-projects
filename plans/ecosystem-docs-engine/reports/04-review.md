# Phase 4 review: docs reader UI

Scope: `git diff -- src/features/docs src/app` plus untracked files, against `briefs/04-reader.md` (with Continuation), spec §5 and `reports/04-reader-report.md`. Static review; I read the code and ran `pnpm vitest run src/features/docs` (result at the end). No `next build` or browser run.

## Verdict: fix needed

No blocker. Two majors (F01, F02) and several minors. Nothing was lost in the `docs-data.tsx` move.

## Moved-code check (nothing lost)

- Removed from `docs-data.tsx`: `DocsPageAside` (re-added, now renders `DocsFollowingCodePanel`), `EXAMPLE_FIELDS`, `DocsSectionHeading`, `DocsProse`, `DocsTitle`, `DocsTombstone`, `DocsHowItsBuilt`, `DocsDetail`, and the `DocsToc` body (now `DocsTocNav` in `docs-toc.tsx`).
- All of these were found in `docs-detail.tsx` or `docs-toc.tsx` with the same markup, `data-testid`s and tier logic. Added props only: `pageKey`, `idPrefix`, `continuous`, `headingLevel`.
- `docs-data.tsx` re-exports `DocsDetail`. Every importer of `docs-data` still resolves: the `DocsDetail`, `DocsToc`, `DocsPageAside`, `docsCodeExamples`, `DocsHomeData`, `DocsEntityRelations`, `DocsSearchResults` and `DocsPrevNext` imports in `src/app` and the tests.
- `docsFeatureKeys` and `DocsFeatureLinkField` moved to `docs-feature-links.tsx` (not `'use client'`). `docs-feature-data.ts` re-exports both, so old importers resolve.
- `docs-detail.tsx` has no server-only imports. `formatDate` is UTC with a fixed locale, so rendering it on the client does not cause a hydration mismatch.

## Spec §5 checklist

| Item | Result |
|---|---|
| Picker: topmost intersecting, 96 px fallback, top of page, 700 ms lock | Implemented in `pickActiveSection` and `hold`. One deviation, see F05. |
| rootMargin `-88px 0px -65% 0px`, threshold `[0, 0.25]` | OK (`docs-scroll-context.tsx:17-18`, `:553`). |
| `aria-current` values | TOC `location` (`docs-toc.tsx:57`), menu `page` (`docs-set-menu.tsx`). OK. |
| Nav auto-scroll | `docs-menu-active-scroll.tsx`: `scrollIntoView({block:'nearest'})` on `activeKey` change. OK. |
| Continuous mode, `replaceState`, no history spam | `replaceDocsUrl` only writes when the URL differs. `jumpTo(..., 'push')` is the only push. Intro and auth ids break this, see F03. |
| Code panel follows the active section | `DocsFollowingCodePanel`. Wrong examples after an operation list, see F04. |
| Deep links | Landing effect plus `skipUrlSyncFor`. Mostly OK, see F03. |
| Server render of first section | `initialActiveId`, first TOC entry `aria-current`, `DocsPageAside` fallback examples. OK. |
| `prefers-reduced-motion` | `docsScrollBehavior()` is used for programmatic smooth scroll. The panel fade has `motion-reduce:` classes. OK. |
| Keyboard access | Real `<a>` and `<button>` elements. The TOC click handler ignores modified clicks. OK. |
| No new dependencies | `package.json` and `pnpm-lock.yaml` have no diff. OK. |
| Duplicate inline code column removed | The `xl:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]` grid and `ReferenceExamples` are gone from `docs-reference.tsx`. The per-operation panels are `xl:hidden`. OK. |
| Effects clean up | Observers, scroll and popstate listeners, `rAF`, `lockTimer` and sentinel observers are all cleaned up. Minor leftovers in F08. |
| Hydration | All `useSyncExternalStore` server snapshots are `null`. `useState` initialisers use props only. No mismatch found. |

## Findings

### F01 (major) — Whole continuous reader re-renders on every active-section change
- Where: `src/features/docs/components/docs-continuous-reader.tsx:110` (`useDocsScroll()` in `DocsContinuousReader`) and `:345-405` (render loop).
- Problem: the reader consumes `activeId` and `activeSection`, so it re-renders on every scroll-spy transition. Each re-render runs `buildDocsPageView`, `docsGeneratedCodeExamples`, `docsPageMarkdown` and a full non-memoised `DocsDetail` for every loaded page, up to 40 or more. `pageExamples` is a new array each time, so every `DocsScrollSection` re-runs its register effect and deep-compares examples. This breaks "no unbounded re-render cost".
- Fix:
  1. Extract the body of the `renderedPages.map` callback into a `React.memo` component `ContinuousPage` in the same file. Its props are `detail`, `isPrimary`, `base`, `projectId`, `canMaintain`, `linkedFields`, `collapsed`, `placeholderHeight`, `registerNode` (a stable callback) and `pageKey`. Inside it, compute `unit`, `idPrefix`, `pageExamples`, `markdown` and `markdownHref` with `useMemo` keyed on `[detail, projectId, base]`.
  2. Keep `activeIndex` in the parent, and pass `collapsed` and `placeholderHeight` as primitives.
  3. Replace the inline `ref={(node) => ...}` at `:389-392` with a `useCallback` of `(pageKey, node)` bound inside `ContinuousPage`, so React stops calling the ref with `null` and then the node on every render.
  4. Add a test that renders the reader with 3 pages, changes the active section, and asserts `buildDocsPageView` is not called again (spy on the module).

### F02 (major) — Continuous mode intro and auth sections get an unreachable `#hash`
- Where: `src/features/docs/components/docs-reference.tsx:1008-1010` and `:1038-1040`.
- Problem: the section `id` is `${idPrefix}introduction` or `${idPrefix}authentication`, but `canonicalHref` is `${pageHref}#introduction` or `#authentication` with no prefix. On a non-primary page (prefixed ids), scrolling into that section does `replaceState` to a URL whose hash matches no element. Reloading or sharing it lands on the wrong page, or on the primary page's `#introduction` if one exists. `jumpTo({href})` for the same href resolves to the wrong DOM node.
- Fix: use `${pageHref}#${introId}` and `${pageHref}#${authId}`. Add a unit test in `docs-continuous-reader.test.tsx` with a non-primary openapi page: assert the intro `<section>`'s `id` equals the hash of its registered `canonicalHref`.

### F03 (minor) — Menu anchor links to a block of a non-primary continuous page resolve to the wrong element
- Where: `docs-scroll-context.tsx:431-466` (`jumpTo` by `href`).
- Problem: for `page#parameters`, `document.getElementById('parameters')` finds the primary page's block. `page.element.contains(inner)` is false, so it falls back to the page top, which is acceptable. `jumpTo` should also try the prefixed id.
- Fix: before `getElementById(anchor)`, derive the page's `idPrefix` with `continuousIdPrefix(pageKey, false)`. The key can be read from the page section's `data-section-key` attribute (`page.element.dataset.sectionKey`). Try `getElementById(prefix + anchor)` first, then the unprefixed id only if the page is the primary one (empty prefix).

### F04 (minor) — Code panel keeps the previous operation's code over a later non-operation section
- Where: `docs-scroll-context.tsx:91-105` (`panelExamplesFor`).
- Problem: the loop walks back through every earlier section in document order, not just ancestors. On a non-continuous openapi or MCP page, an "extras" section (depth 2) after the operation list is active, and the panel keeps the last operation's code. This breaks spec §5.3 item 3 ("rather than leaving the previous operation's code pinned over the wrong section").
- Fix: in the loop, resolve `const active = sections[index]`. At each `at < index`, skip the candidate when `candidate.depth >= active.depth`. Accept only the active section itself, or a section with a strictly smaller depth, which is an ancestor. Add a test in `docs-scroll-context.test.tsx`: sections `[block d2 (undefined), op d3 (examples), extras d2 (undefined)]` with active = extras must return the `fallback`.

### F05 (minor) — Picker deviates from the spec by excluding parent sections
- Where: `docs-scroll-context.tsx:68-74`.
- Problem: it picks the topmost intersecting leaf, skipping any section that contains another intersecting one, where the spec says the topmost intersecting element. This is a reasonable [inferred] choice, but the report must record it and a test must pin it.
- Fix: record it in `reports/04-reader-report.md` under inferred decisions. Add a `pickActiveSection` test with a parent and a child both intersecting that expects the child.

### F06 (minor) — Bottom blocks in continuous mode belong to the target page only
- Where: `src/app/(app)/projects/[projectId]/docs/[...key]/page.tsx:262-303`.
- Problem: after `DocsContinuousReader`, the page renders `DocsEntityRelations`, `DocsAboutPage`, `DocsPageProvenanceData` and `DocsPrevNext` for the deep-linked page only. They sit after the 3 to N loaded pages and the bottom sentinel, which is misleading, and `DocsPrevNext` links are redundant with the continuous flow.
- Fix: when `continuous` is true, render `DocsPrevNext` as null and move `DocsEntityRelations`, `DocsAboutPage` and `DocsPageProvenanceData` to a collapsed footer (`<details>`). That footer should be labelled with the target page title. Alternatively, skip them in continuous mode and record the choice in the report.

### F07 (minor) — `DocsPageActions.followActive` is dead code
- Where: `docs-page-actions.tsx:15-27`. `grep followActive` shows no caller.
- Fix: delete the prop, `activeMarkdownFor` usage and `useDocsScroll` import from `DocsPageActions`, then delete `activeMarkdownFor` and its test if it is unused. Alternatively, pass `followActive` from `DocsDetail` when `continuous` is set and test it. Pick one.

### F08 (minor) — Small resource leaks and races
- `docs-continuous-reader.tsx:104,149-150`: one `abortRef` holds only the latest controller. Two overlapping fetches (before and after) leave the first un-aborted on unmount. Use `const controllers = useRef(new Set<AbortController>())`, add on start, delete in `finally`, and abort all in the unmount cleanup.
- `docs-continuous-reader.tsx:196-206`: the prepend layout effect also fires on `loadedByKey` changes caused by an `after` fetch. If both fetches overlap, it can consume the pending prepend measurement before the prepend renders. Key `pendingPrependRef` consumption on `startIndex` changing only: store `startIndex` in the pending record and skip the compensation when `startIndex === pending.startIndex`.
- `docs-page-actions.tsx:30-32`: `setTimeout(() => setCopied(false), 2000)` is never cleared on unmount. Pre-existing, but this file was edited. Hold the id in a ref and clear it in a `useEffect` cleanup.
- `docs-scroll-context.tsx:559-564`: on cleanup, `intersecting.current` is not cleared. Under React strict mode's double effect, stale ids can persist until the new observer's initial callbacks fire. Add `intersecting.current.clear()` in the cleanup.

### F09 (minor) — Report omissions
- `reports/04-reader-report.md` does not list the pre-existing edits kept, changed or removed, which the Continuation asked for. Add a short "Pre-existing edits" section covering: `docs-code-panel.tsx` (kept, `?lang=` added), `docs-data.tsx` (367 lines moved to `docs-detail.tsx` and `docs-toc.tsx`, nothing dropped), `docs-feature-links.tsx` and `docs-feature-data.ts` (key helpers moved, re-exported), `docs-scroll-context.tsx` (kept, extended).

## Verification
See the last line for the `pnpm vitest run src/features/docs` result.
