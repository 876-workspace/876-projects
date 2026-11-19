# Phase 5b Report: Markdoc renderers, four layers in nav, "Using it / How it's built" toggle, Under the hood links

- Brief: `plans/ecosystem-docs-engine/briefs/05b-markdoc-renderers.md`
- Binding spec: `plans/ecosystem-docs-engine/research/docs-engine-spec.md` §1, §3, §4.2, §5.4
- Repository: `/root/projects/876-projects`
- Branch: `feature/ecosystem-docs-engine`
- Date: 2026-11-19

## Outcome

Completed Phase 5b strictly within `src/features/docs/**` (plus this report). Implemented React renderers for all 28 allowlisted Markdoc tags from `@876/projects/docs-markdoc` (zero `dangerouslySetInnerHTML`, strict URL scheme allowlisting matching the SDK validator, AST + render-time forbidden-content stripping, server-renderable), wired Markdoc rendering into `DocsSectionBody` / `DocsDetail` / `DocsCodePanel` while keeping existing non-Markdoc Markdown and `exhibit` pages intact, grouped left navigation and set switching into the four D04 layers (`Guides`, `Reference`, `Internals`, `Operations`), added an accessible `"Using it / How it's built"` button-group toggle persisted to `localStorage['docs.layerMode']` and `?view=built` via `history.replaceState`, and wired `{% under-the-hood %}` links to underlying API/service operations.

All 32 test files in `src/features/docs` (256 tests, including dedicated render tests for all 28 tags, forbidden-content security tests, four-layer nav tests, and toggle tests), all 8 App Router docs test files in `src/app/(app)/projects/[projectId]/docs` (42 tests), ESLint across all 26 new/modified files (0 errors, 0 warnings), and `NODE_OPTIONS="--max-old-space-size=4096" pnpm tsc --noEmit -p .` (0 errors) pass.

## Work performed

1. **Markdoc sanitization, normalization & React rendering (`src/features/docs/markdoc/`):**
   - Built `sanitize.ts` consuming `parseMarkdoc`, `transformMarkdoc`, `MARKDOC_TAG_REGISTRY`, `MARKDOC_ATTRIBUTE_MAX_DEPTH`, `isAllowedMarkdocTag`, and `isForbiddenMarkdocAttribute` from `@876/projects/docs-markdoc`.
   - Enforced strict allowlist URL checks (`isAllowedMarkdocHref`: `https:`, `http:`, `mailto:`, relative; `isAllowedMarkdocImageSrc`: `https:`, `http:`, relative — rejecting `javascript:`, `data:`, `vbscript:`, `file:`, protocol-relative `//`), raw HTML and downgraded forbidden-link stripping on non-code text nodes (preserving TypeScript generics and `<PLACEHOLDERS>`), full subtree removal for disabled (`if`, `else`, `partial`, `slot`) and unknown tags, orphan child tag removal, max attribute nesting depth 8, Zod schema validation (dropping invalid tags such as path-traversal `{% source path="../..." /%}`), and secret default masking (`<SECRET_VALUE>`).
   - Built `render.tsx` (`renderMarkdocNode`, `MarkdocTreeView`, `MarkdocContent`) implementing the Markdoc `$$mdtype: 'Tag'` React renderer contract with strict HTML element allowlisting, forbidden-prop stripping, zero `dangerouslySetInnerHTML`, root `article` unwrapping (preventing nested `<article>` inside `DocsDetail`), and `DecisionContextProvider` wiring when `projectId` is present.
   - Built `extract-examples.ts` to extract `{% code panel="aside" %}` snippets for `DocsCodePanel` without duplicating them on `xl:` desktop viewports.
2. **All 28 Markdoc tag renderers (`src/features/docs/markdoc/components/`):**
   - **API & callable tags (`api-tags.tsx`):** `Endpoint` (method pill, path, auth, dataScope, internal/deprecated badges), `Method` (name, kind badge, async, package, since, monospace signature), `Returns` (open for `2xx`/non-error, collapsed `<details>` for `4xx`/`5xx`), `SideEffects` (title, async badge, bullets).
   - **Attribute trees (`attribute-tags.tsx`):** `AttributeList`, `Attribute`, `EnumValue` supporting location sub-groups (`Path`, `Query`, `Header`, `Body`, `Arguments`, `Flags`, `Environment`, `Props`), badges (`Required`, `Nullable`, `Expandable`, `Includable`, `Secret` -> `<SECRET_VALUE>`, `PII`, `Deprecated`), inline enum meanings, `Show child attributes/parameters` (`data-testid="subfields-btn"`), `Expand all` (`data-testid="toggle-all"`), and `More attributes/parameters` (`data-testid="more-attributes-btn"`).
   - **Error catalogue (`error-tags.tsx`):** `Errors` (with `searchable=true` live code/domain search and domain filter buttons) and `ErrorItem` (stable `#<code>` anchor, HTTP status, retryable badge, domain, deprecated/`renamedTo` anchor link).
   - **Code blocks & tabs (`code-tags.tsx`):** `CodeTabs` (accessible `tablist`/`tab`/`tabpanel`, arrow/Home/End keyboard nav, `syncKey="codeLanguage"` synced to `localStorage['docs.codeLanguage']` and `?lang=` via `replaceState`) and `CodeBlock` (language, title, kind, variant, Copy button, `xl:hidden` dedup when `panel="aside"` and `hasAsidePanel` is active).
   - **Guide tags (`guide-tags.tsx`):** `Callout` (all 7 Stripe types + ISO `region` badge), `Steps` & `Step` (`numbered`/`collapsible`/`checklist`, step numbers, `scope` badges, `destructive` badge, `expanded` initial state with `aria-expanded`), `Tabs` & `Tab` (accessible tablist + keyboard navigation + `syncKey` persistence).
   - **Diagrams (`diagram-tags.tsx`):** `StateMachine` (reusing `StatesExhibit` from `src/features/exhibits/renderers/states.tsx`, plus Statuses table and distinct **Changes that are not allowed** table for `allowed=false`), `State`, `Transition`, `Sequence` (reusing `SequenceExhibit` from `src/features/exhibits/renderers/sequence.tsx` + `<figcaption>`), and `SequenceStep`.
   - **Internals, provenance & audience (`internals-tags.tsx`):** `Entity` (canonical link, kind, owner, entityKey), `Rule` (name, `Applies in` region badges, `status` never exposed in reader DOM), `Source` (collapsed `<details>` in `"Using it"` mode, open in `"How it's built"` mode, inline inside `UnderTheHood` or `Internals` layer), `Decision` (reusing `DecisionChip` from `src/features/decisions/decision-chip.tsx`), `UnderTheHood` (collapsible bridge closed in `"Using it"` / auto-open in `"How it's built"`, rendering clickable links to underlying API/service operations via `targetEntity` + `references` + child links), `UsedBy` (clickable resolved `targets` links + authored children), `Visibility` (`for="agents"` omitted from human DOM, `for="maintainers"` gated on `canMaintain`, `for="humans"`/`"all"` rendered).
   - **Primitives (`primitives.tsx`):** `MarkdocLink`, `MarkdocImage`, `MarkdocTable` (built-in `{% table %}` and GFM tables), `MarkdocPre`.
3. **Page view integration:**
   - Updated `docs-section-body.tsx` to route Markdoc segments (`containsMarkdocTags`) through `MarkdocContent` while leaving plain Markdown and ` ```exhibit ` segments untouched on `<Markdown>` / `<DocsExhibit>`.
   - Updated `docs-tiers.ts` (`isCodeLevelText`) to inspect `extractMarkdocLintSignals(text).readerProse` for Markdoc sections so `{% source %}`, `{% under-the-hood %}`, and `{% entity %}` do not falsely yank reader sections into `DocsHowItsBuilt`.
   - Updated `docs-detail.tsx`, `docs-data.tsx`, and `docs-continuous-reader.tsx` to sync `DocsHowItsBuilt` with the layer toggle via `DocsBuiltDisclosure`, pass Markdoc render context (`docsBase`, `projectId`, `canMaintain`, `references`, `hasAsidePanel`, `pageLayer`), and feed Markdoc `panel="aside"` examples to `DocsCodePanel`.
4. **Four layers in nav & `"Using it / How it's built"` toggle:**
   - Added `docs-layers.ts` defining the four D04 layers (`Guides`, `Reference`, `Internals`, `Operations`), `DOCS_SET_KEYS` (+ forward-compatible `operations`) mapping, `Internals` visibility gating, and `withLayerModeHref`.
   - Added `docs-layer-context.tsx` (`useSyncExternalStore` over `?view=built` URL param + `localStorage['docs.layerMode']` + `'docs:layer-mode'`/`storage`/`popstate` events + `DocsLayerProvider` + `DocsBuiltDisclosure`), `docs-layer-toggle.tsx` (`role="group"` button group with `aria-pressed` and keyboard navigation), `docs-layer-nav.tsx`, and `docs-set-switcher.tsx`.
   - Wired `<DocsLayerToggle />` and four-layer `DocsSetSwitcher` into `docs-reader-header.tsx`, wired `DocsLayerNav` and `?view=built` link preservation into `docs-set-menu.tsx` and `docs-set-view.tsx`, and gated `Internals` catalog cards in `docs-project-block.tsx`.
5. **Tests:**
   - Added `src/features/docs/docs-layers.test.ts`, `src/features/docs/components/docs-layer-nav-toggle.test.tsx`, and `src/features/docs/markdoc/markdoc-renderers.test.tsx`.

## Changes

### New files
- `src/features/docs/docs-layers.ts`
- `src/features/docs/docs-layers.test.ts`
- `src/features/docs/components/docs-layer-context.tsx`
- `src/features/docs/components/docs-layer-toggle.tsx`
- `src/features/docs/components/docs-layer-nav.tsx`
- `src/features/docs/components/docs-layer-nav-toggle.test.tsx`
- `src/features/docs/components/docs-set-switcher.tsx`
- `src/features/docs/markdoc/sanitize.ts`
- `src/features/docs/markdoc/extract-examples.ts`
- `src/features/docs/markdoc/context.tsx`
- `src/features/docs/markdoc/render.tsx`
- `src/features/docs/markdoc/index.ts`
- `src/features/docs/markdoc/components/primitives.tsx`
- `src/features/docs/markdoc/components/attribute-tags.tsx`
- `src/features/docs/markdoc/components/api-tags.tsx`
- `src/features/docs/markdoc/components/error-tags.tsx`
- `src/features/docs/markdoc/components/code-tags.tsx`
- `src/features/docs/markdoc/components/guide-tags.tsx`
- `src/features/docs/markdoc/components/diagram-tags.tsx`
- `src/features/docs/markdoc/components/internals-tags.tsx`
- `src/features/docs/markdoc/components/index.ts`
- `src/features/docs/markdoc/markdoc-renderers.test.tsx`
- `plans/ecosystem-docs-engine/reports/05b-markdoc-renderers-neon-report.md`

### Modified files
- `src/features/docs/docs-tiers.ts`: Markdoc-aware `isCodeLevelText` via `extractMarkdocLintSignals`.
- `src/features/docs/components/docs-section-body.tsx`: Render Markdoc segments via `MarkdocContent`; preserve plain Markdown and `exhibit` fences.
- `src/features/docs/components/docs-detail.tsx`: Sync `DocsHowItsBuilt` with `DocsBuiltDisclosure`; forward Markdoc context and avoid mobile `panel="aside"` duplication.
- `src/features/docs/components/docs-data.tsx`: Include Markdoc `panel="aside"` snippets in `docsPagePanelExamples`.
- `src/features/docs/components/docs-continuous-reader.tsx`: Include Markdoc `panel="aside"` snippets in continuous mode.
- `src/features/docs/components/docs-reader-header.tsx`: Mount `DocsLayerToggle` and delegate `DocsSetSwitcher` to the four-layer switcher.
- `src/features/docs/components/docs-set-menu.tsx`: Group optional `sets` by four layers via `DocsLayerNav`, tag `data-docs-layer`, and preserve `?view=built` on links.
- `src/features/docs/components/docs-set-view.tsx`: Pass `sets` into `DocsSetMenuNav`.
- `src/features/docs/components/docs-project-block.tsx`: Gate `Internals` catalog cards/links by layer mode and preserve `?view=built` on links.

## Decisions

1. **Markdoc React tree renderer over `@876/projects/docs-markdoc`:** `@markdoc/markdoc` is installed in `sdk/package.json` (strictly isolated by pnpm so `@markdoc/markdoc` is not directly resolvable from `src/`), and `sdk/src/docs-markdoc` exports `parseMarkdoc`, `transformMarkdoc`, `validateMarkdoc`, and `MARKDOC_CONFIG` but not `Markdoc.renderers.react`. Without modifying `sdk/**` or adding dependencies, `renderMarkdocNode` consumes `transformMarkdoc`'s `RenderableTreeNode` (`$$mdtype: 'Tag'`) with `@markdoc/markdoc`'s React renderer semantics plus allowlist element/prop sanitization.
2. **External store (`useSyncExternalStore`) for cross-sibling layer mode sync:** In `src/app/(app)/projects/[projectId]/docs/[...key]/page.tsx` (outside 05b ownership), `DocsReaderHeader` and `DocsDetail` are siblings without a shared provider. Using the same `useSyncExternalStore` + URL/localStorage/event pattern as `docs-code-panel.tsx` keeps header toggle, set switcher, left nav, catalog cards, `DocsHowItsBuilt`, `{% under-the-hood %}`, and `{% source %}` synchronized live without modifying route files.
3. **Direct reuse of exhibit renderers without touching `src/features/exhibits/registry.ts`:** `StateMachine` and `Sequence` import `StatesExhibit` and `SequenceExhibit` directly (validating payloads with `statesDiagramSchema` / `sequenceSchema` from `@876/projects/exhibits`), so no changes to `src/features/exhibits/registry.ts` were needed.
4. **AST-level forbidden-content stripping:** Markdoc's default `transform()` unwraps undefined/disabled tags (`{% if %}`, `{% unknown %}`) and leaves their children in the output tree, and `markdown-it` permits `data:image/png;base64,...` images. Sanitizing the parsed AST before `transformMarkdoc` and re-checking in `renderMarkdocNode` guarantees disabled/unknown tag subtrees, raw HTML, forbidden URL schemes, expressions, path-traversal `{% source %}`, and secret defaults never reach the DOM.

## Verification

| Check | Command | Result | Observed |
|---|---|---|---|
| Docs feature test suite | `pnpm vitest run src/features/docs` | Pass (exit 0) | 32 test files passed (32), 256 tests passed (256), 0 failed. |
| Docs App Router route tests | `pnpm vitest run src/app/\(app\)/projects/\[projectId\]/docs` | Pass (exit 0) | 8 test files passed (8), 42 tests passed (42), 0 failed. |
| ESLint on all touched/created files | `pnpm eslint src/features/docs/docs-layers.ts src/features/docs/docs-layers.test.ts src/features/docs/docs-tiers.ts src/features/docs/components/docs-layer-context.tsx src/features/docs/components/docs-layer-toggle.tsx src/features/docs/components/docs-layer-nav.tsx src/features/docs/components/docs-layer-nav-toggle.test.tsx src/features/docs/components/docs-set-switcher.tsx src/features/docs/components/docs-reader-header.tsx src/features/docs/components/docs-set-menu.tsx src/features/docs/components/docs-set-view.tsx src/features/docs/components/docs-project-block.tsx src/features/docs/components/docs-section-body.tsx src/features/docs/components/docs-detail.tsx src/features/docs/components/docs-data.tsx src/features/docs/components/docs-continuous-reader.tsx src/features/docs/markdoc/` | Pass (exit 0) | 0 errors, 0 warnings. |
| Web TypeScript typecheck | `NODE_OPTIONS="--max-old-space-size=4096" pnpm tsc --noEmit -p .` | Pass (exit 0) | 0 errors across the entire web project (0 errors in owned files). |
| Machine cleanup check | `fleet-reap` | Pass (exit 0) | Exited 0 cleanly with no reported stale sessions or orphans. |
| Web app build (`next build`) | Not run | Not run | Forbidden on hz-main per `00-shared-rules.md`. |

## Out-of-scope edits

None. All edits are strictly inside `src/features/docs/**` and this report (`plans/ecosystem-docs-engine/reports/05b-markdoc-renderers-neon-report.md`). Did not touch `apps/api/**`, `cli/**`, `sdk/**`, `mcp/**`, `src/app/**`, `package.json`, `pnpm-lock.yaml`, `plans/mcp-tool-surface/**`, or `scripts/agent-tools/fleet-reap.sh`. Did not commit, push, switch branches, stash, reset, or checkout files.

## Not done

- **`sdk/src/docs-markdoc` re-export of `Markdoc.renderers.react`:** `sdk/src/docs-markdoc/index.ts` does not export `Markdoc.renderers.react` (and root `package.json` does not list `@markdoc/markdoc` under pnpm strict resolution). Left untouched per Brief rules ("Do not touch `sdk/**`", "no new dependencies"); `src/features/docs/markdoc/render.tsx` renders `transformMarkdoc`'s `RenderableTreeNode` directly using the same `$$mdtype: 'Tag'` contract.
- **`operations` doc set & `layer` metadata in SDK/API:** `sdk/src/docs-templates.ts` (`DOCS_SET_KEYS` / `DOCS_SETS`) and `apps/api/src/modules/docs/docs.catalog.ts` do not yet include the `operations` set key or a `layer` field on `DOCS_SETS` (outside 05b ownership). `src/features/docs/docs-layers.ts` maps all 12 current `DOCS_SET_KEYS` plus forward-compatible `operations` in the reader.
- **Passing `sets` to `DocsSetMenuNav` on detail route pages (`src/app/(app)/projects/[projectId]/docs/[...key]/page.tsx` and `products/[productKey]/page.tsx`):** Those route files are outside 05b ownership (`src/features/docs/**`). `DocsSetView` and `DocsReaderHeader` already pass `sets`; detail route pages get the header toggle + four-layer set switcher automatically, and will also show the left-sidebar four-layer nav once their `<DocsSetMenuNav>` calls pass `sets`.
- **876 Projects MCP calls (`projects_context`, `execution.report`, `projects_session`):** Intentionally not called per implementer prompt instructions.

## Notes for the orchestrator

1. **Optional 1-line route wiring:** In `src/app/(app)/projects/[projectId]/docs/[...key]/page.tsx` and `src/app/(app)/projects/[projectId]/docs/products/[productKey]/page.tsx`, passing `sets={placement && catalogData ? placementTabs(base, catalogData, placement) : []}` (or `productTabs(base, product)`) into `<DocsSetMenuNav>` will render `DocsLayerNav` above the page list in the left sidebar on detail pages as well as set pages.
2. **Optional SDK follow-ups (Phase 6 or cleanup):**
   - Exporting a thin `renderMarkdocReact` helper from `sdk/src/docs-markdoc/index.ts` if you want `src/features/docs/markdoc/render.tsx` to delegate to `@markdoc/markdoc`'s `renderers.react` directly while keeping our allowlist sanitization layer.
   - Adding `'operations'` to `DOCS_SET_KEYS` and `layer` metadata to `DOCS_SETS` in `sdk/src/docs-templates.ts` (and updating `apps/api/src/modules/docs/docs.catalog.ts`). `src/features/docs/docs-layers.ts` is already compatible with `'operations'`.
3. **Tree state:** Pre-existing uncommitted edits from other sessions in `apps/api/src/modules/guidance/**`, `cli/**`, `sdk/src/guidance/**`, `plans/mcp-tool-surface/**`, and `scripts/agent-tools/fleet-reap.sh` were left completely untouched.

## Fix pass 1

Applied all six findings (`F01`–`F06`) from `plans/ecosystem-docs-engine/reports/05b-review.md`.

### Changes per finding

- **F01 (high) — `withLayerModeHref` keeps relative links relative:**
  - `src/features/docs/docs-layers.ts:177-224`: Updated `withLayerModeHref` to skip `new URL(...)` for hrefs that do not start with `/` (splitting path, query, and hash via `/^([^?#]*)(?:\?([^#]*))?(#.*)?$/`, editing only `view` with `URLSearchParams`, and rejoining), skip protocol-relative `//` URLs, and keep root-absolute (`/docs/...`) rewriting unchanged. Extended `parseDocsLayerModeParam` to accept `string | readonly string[] | null | undefined` for Next.js `searchParams.view`.
  - `src/features/docs/docs-layers.test.ts:110-157`: Added unit tests covering `withLayerModeHref('../a?lang=ts#h', 'built') === '../a?lang=ts&view=built#h'`, `../guides/x`, `sibling`, `./create#top`, bare `?x=1`, `using`-mode removal, protocol-relative passthrough, and array query params.
  - `src/features/docs/markdoc/markdoc-renderers.test.tsx:1017-1049`: Added render test verifying relative and query-only Markdoc links stay relative in `built` mode.
- **F02 (medium) — First server render honours `?view=built`:**
  - `src/app/(app)/projects/[projectId]/docs/[...key]/page.tsx:72-86,199-359`: Read `searchParams.view` and wrapped the reader tree in `<DocsLayerProvider initialMode={parseDocsLayerModeParam(view) ?? undefined}>`.
  - `src/app/(app)/projects/[projectId]/docs/products/[productKey]/page.tsx:50-64,100-172`: Same `searchParams.view` + `<DocsLayerProvider>` wiring.
  - `src/app/(app)/projects/[projectId]/docs/changes/page.tsx:26-48,68`: Same `searchParams.view` + `<DocsLayerProvider>` wiring.
  - `src/app/(app)/projects/[projectId]/docs/undecided/page.tsx:26-44,63`: Same `searchParams.view` + `<DocsLayerProvider>` wiring.
  - `src/app/(app)/projects/[projectId]/docs/sets/[setKey]/page.tsx:38-52,81-88` and `src/app/(app)/projects/[projectId]/docs/products/[productKey]/[setKey]/page.tsx:50-63,93-100`: Also wired `searchParams.view` + `<DocsLayerProvider>` around `<DocsSetView>` (which renders `DocsReaderHeader`).
  - `src/features/docs/components/docs-layer-nav-toggle.test.tsx:162-204`: Added `renderToStaticMarkup` test verifying `<DocsLayerProvider initialMode="built">` server-renders `data-layer-mode="built"`, `Internals` in nav, and an open `<details open="" data-layer-state="open">` under-the-hood disclosure (contrasted with `initialMode="using"`).
  - `src/app/(app)/projects/[projectId]/docs/[...key]/page.test.tsx:733-774`: Added `renderToStaticMarkup` route test verifying `?view=built` server-renders `data-layer-mode="built"` and an open under-the-hood disclosure.
- **F03 (medium) — Server-render Markdoc parse/sanitize outside client bundles:**
  - `src/features/docs/markdoc/render.tsx:1,216-227`: Removed `'use client'` from `render.tsx` so `prepareMarkdocTree` and `renderMarkdocNode` run on the server and normalized `references` `Map` inputs to plain records when crossing into client `MarkdocRenderProvider`.
  - `src/features/docs/markdoc/components/api-tags.tsx:1`: Removed unnecessary `'use client'` from hook-free `Endpoint`, `Method`, `Returns`, and `SideEffects`.
  - `src/features/docs/markdoc/url-safety.ts:1-46`, `src/features/docs/markdoc/sanitize.ts:10-15`, `src/features/docs/markdoc/components/primitives.tsx:8-11`: Extracted zero-dependency `isAllowedMarkdocHref` and `isAllowedMarkdocImageSrc` into `url-safety.ts` (re-exported by `sanitize.ts`) so client `primitives.tsx` does not pull `sanitize.ts` or `@876/projects/docs-markdoc` into browser bundles.
  - `src/features/docs/markdoc/markdoc-renderers.test.tsx:156-184`: Added static guard test asserting `render.tsx` has no `'use client'` directive and no `'use client'` file in `src/features/docs/markdoc/**` has a runtime import of `sanitize.js` or `@876/projects/docs-markdoc`.
- **F04 (low) — Gate `{% decision %}` by layer mode:**
  - `src/features/docs/markdoc/components/internals-tags.tsx:256-330`: Updated `Decision` to read `useMarkdocRenderContext()`; renders inline inside `UnderTheHood` (`insideBuiltDisclosure`) or on `Internals` pages (`pageLayer === 'internals'`), and otherwise wraps the chip in `<DocsBuiltDisclosure markdocTag="decision" summary="Decision">` (closed in `"Using it"` mode, open in `"How it's built"` mode, matching `Source`).
  - `src/features/docs/markdoc/markdoc-renderers.test.tsx:636-695`: Updated test #22 to verify `{% decision %}` is inside a closed `<details>` in `using` mode, open `<details>` in `built` mode, and inline without `<details>` on `pageLayer="internals"` and inside `{% under-the-hood %}`.
- **F05 (low) — Fix `DocsLayerToggle` arrow key navigation:**
  - `src/features/docs/components/docs-layer-toggle.tsx:23-34`: Changed `ArrowLeft` to `(index - 1 + count) % count`, kept `ArrowRight` as `(index + 1) % count`, and removed the loose `Home`/`End` handlers.
  - `src/features/docs/components/docs-layer-nav-toggle.test.tsx:150-160`: Verified both `ArrowRight` and `ArrowLeft` wrap cleanly across the toggle buttons.
- **F06 (low) — Use `next/link` for internal Markdoc links:**
  - `src/features/docs/markdoc/components/primitives.tsx:3,22-64`: Rendered `next/link` `<Link href={resolvedHref} ...>` for internal/relative links (preserving `?view=built` in `built` mode) and kept plain `<a>` for `http(s):` (with `rel="noopener noreferrer"`) and `mailto:`.
  - `src/features/docs/markdoc/markdoc-renderers.test.tsx:1017-1049`: Verified internal/relative links, external `https:` links (`rel="noopener noreferrer"`), and `mailto:` links.

### Fix pass 1 verification

| Check | Command | Result | Observed |
|---|---|---|---|
| Docs feature test suite | `pnpm vitest run src/features/docs` | Pass (exit 0) | 32 test files passed (32), 260 tests passed (260), 0 failed. |
| Docs App Router route tests | `pnpm vitest run 'src/app/(app)/projects/[projectId]/docs'` | Pass (exit 0) | 8 test files passed (8), 43 tests passed (43), 0 failed. |
| Web TypeScript typecheck | `NODE_OPTIONS="--max-old-space-size=4096" pnpm tsc --noEmit -p .` | Pass (exit 0) | 0 errors across the web project (server components importing client components typecheck cleanly). |
| ESLint on touched files | `pnpm eslint src/features/docs/docs-layers.ts src/features/docs/docs-layers.test.ts src/features/docs/components/docs-layer-toggle.tsx src/features/docs/components/docs-layer-nav-toggle.test.tsx src/features/docs/markdoc/ 'src/app/(app)/projects/[projectId]/docs/[...key]/page.tsx' 'src/app/(app)/projects/[projectId]/docs/[...key]/page.test.tsx' 'src/app/(app)/projects/[projectId]/docs/products/[productKey]/page.tsx' 'src/app/(app)/projects/[projectId]/docs/changes/page.tsx' 'src/app/(app)/projects/[projectId]/docs/undecided/page.tsx' 'src/app/(app)/projects/[projectId]/docs/sets/[setKey]/page.tsx' 'src/app/(app)/projects/[projectId]/docs/products/[productKey]/[setKey]/page.tsx'` | Pass (exit 0) | 0 errors, 0 warnings. |
| Machine cleanup check | `fleet-reap` | Pass (exit 0) | Exited 0 cleanly with no reported stale sessions or orphans. |
| Web app build (`next build`) | Not run | Not run | Forbidden on hz-main per `00-shared-rules.md`. |
