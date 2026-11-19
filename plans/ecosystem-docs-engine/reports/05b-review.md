# Phase 5b review: Markdoc renderers, four-layer nav, layer toggle

Verdict: **fix needed** (one functional bug, F01; the rest are small).

Checked: `pnpm vitest run src/features/docs` passes (32 files, 256 tests). No `dangerouslySetInnerHTML` outside a test that asserts its absence. `sdk/**` is not modified by this phase (the modified `sdk/src/guidance/*` files belong to another worker). `package.json` is unchanged and there are no new dependencies. All 28 tags map to a component in `markdoc/components/index.ts`. The link and image allowlists in `sanitize.ts:39-87` are stricter than the validator's denylist, so there is no XSS gap there. Four layers are in the nav, and the toggle has `role=group`, `aria-pressed` and a URL `replaceState`.

## F01 (high): `withLayerModeHref` turns relative links into root-absolute links
- File: `src/features/docs/docs-layers.ts:195-208`, used by `src/features/docs/markdoc/components/primitives.tsx:33-36`.
- Problem: `new URL(href, 'https://docs.local')` resolves a relative `href` against `/`. In "How it's built" mode, an authored link such as `../guides/x` or `sibling` becomes `/guides/x` or `/sibling` and points to the wrong page. I confirmed `new URL('../guides/x','https://docs.local').pathname === '/guides/x'`.
- Fix: in `withLayerModeHref`, skip URL resolution for hrefs that do not start with `/`. Split the href with a regex into path, query and hash, edit only the `view` parameter in the query with `URLSearchParams`, and rejoin the parts. Add a test in `docs-layers.test.ts` that `withLayerModeHref('../a?lang=ts#h','built') === '../a?lang=ts&view=built#h'`, and that a bare `?x=1` is handled. Rewriting root-absolute paths (`/docs/...`) can keep working as it does now.

## F02 (medium): first render ignores `?view=built`
- File: `src/features/docs/components/docs-layer-context.tsx:123-130`.
- Problem: `DocsLayerProvider` and `initialMode` are never used anywhere. The server snapshot is therefore always `'using'`. A shared `?view=built` link server-renders with everything collapsed and Internals hidden, then flips after hydration.
- Fix: in the docs page server components that render `DocsReaderHeader` (find with `grep -rn DocsReaderHeader src/app`), read `searchParams.view`. Wrap the reader in `<DocsLayerProvider initialMode={parseDocsLayerModeParam(view) ?? undefined}>`. Add a `renderToStaticMarkup` test that a provider with `initialMode="built"` renders `data-layer-mode="built"` and an open under-the-hood section.

## F03 (medium): Markdoc parse and sanitise run in the client bundle
- File: `src/features/docs/markdoc/render.tsx:1` (`'use client'`).
- Problem: `MarkdocContent` calls `prepareMarkdocTree` inside a client module. The Markdoc parser, validator and registry ship to the browser, and every page re-parses on hydration. The brief says "server-rendered".
- Fix: remove `'use client'` from `render.tsx`. `renderMarkdocNode` and `MarkdocContent` are pure and need no hooks. Keep `'use client'` only in components that use hooks (those already in `components/*` and `docs-layer-*`). Re-run the tests and confirm the Next build graph accepts a server component importing client components.

## F04 (low): `{% decision %}` is not gated by the layer mode
- File: `src/features/docs/markdoc/components/internals-tags.tsx:253-299`.
- Problem: spec §1 and §5.4 say decisions render inline only in "How it's built" mode (or inside under-the-hood/internals). `Decision` always renders, even in "Using it" mode on a Guide.
- Fix: in `Decision`, read `useMarkdocRenderContext()` and `useDocsLayerState()`. If `mode !== 'built' && !ctx.insideBuiltDisclosure && ctx.pageLayer !== 'internals'`, wrap the chip in `<DocsBuiltDisclosure summary="Decision">` (the same pattern as `Source`). Add a test (a decision is inside a closed `<details>` in using mode and open in built mode).

## F05 (low): toggle arrow keys and focus are loose
- File: `src/features/docs/components/docs-layer-toggle.tsx:16-31`.
- Problem: `ArrowLeft` and `ArrowRight` both move to `(index+1)%n`, which is only correct for two options. `Home` and `End` only move focus and do not change the mode. Native buttons are already Tab-reachable, so the arrow handler adds nothing unless it is correct.
- Fix: use `ArrowLeft` → `(index-1+n)%n` and `ArrowRight` → `(index+1)%n`. Alternatively delete `onKeyDown` entirely and rely on Tab, Enter and Space. Keep the existing test only if it covers the chosen behaviour.

## F06 (low): internal Markdoc links are plain `<a>`
- File: `src/features/docs/markdoc/components/primitives.tsx:37-48`.
- Problem: internal docs links do a full page load instead of a client navigation, which loses the reader's scroll and the continuous-reader state.
- Fix: for non-external, non-`mailto:` hrefs, render `next/link` `<Link href={resolvedHref}>` with the same props. Keep `<a>` for `http(s):` and `mailto:`.
