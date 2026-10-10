# 033 — Projects rich plan editor engine

**Status:** provisionally selected 2026-10-10 (B1), pending the release gates
below. Tiptap 3.x is the Projects rich plan editor engine. D1 promotes only the Tiptap spike dependencies and must close
the bundle mitigation below. The Editor.js spike stays under
`apps/projects/spikes/editorjs/` as evidence and is not imported by
production code.

## Context

Phase A established the renderer-independent RichDoc contract
(`@876/projects/richdoc`) with converters, safe static HTML, block diff and
the `RichDocAdapter` interface. B1 built two runnable equivalent spikes
against the shared fixture (`RICHDOC_SPIKE_MARKDOWN` /
`createRichDocSpikeDoc`) covering paragraph, headings, bulleted/numbered
lists, checklist, quote, divider, callout, code, table, image, reference,
dependency and Mermaid, plus marks and mentions. Budgets were agreed before
measurement in `apps/projects/spikes/harness/measure.ts`.

The user's stated preference was Editor.js. Per the brief it counted only
if the evidence supported it.

## Evidence

Headless Chromium (Playwright, Linux x64), `spikes/*.browser.test.ts`;
bundles via `node spikes/bundle.mjs` (esbuild, minified ESM, engine only —
`@876/*` ships once either way and is externalized).

| Dimension (budget)               | Editor.js                      | Tiptap                   |
| -------------------------------- | ------------------------------ | ------------------------ |
| Typing p95 (≤ 100 ms/char)       | 25.3 ms                        | 24.4 ms                  |
| 1000-block mount (≤ 5000 ms)     | 899.8 ms                       | 91.5 ms                  |
| 1000-block serialize (≤ 2000 ms) | 87.2 ms                        | 10.0 ms                  |
| Engine bundle (≤ 350 KiB)        | 308.9 KiB pass                 | 440.9 KiB **fail**       |
| Fixture round-trip, stable IDs   | pass (6/6 unit)                | pass (6/6 unit)          |
| Browser suite                    | 4/6, 2 need a confirmation run | 7/7                      |
| Read-only                        | per-tool opt-in retrofit       | native `editable: false` |
| Reorder/insert, ID stability     | measured, needs confirmation   | pass                     |
| Collaboration path               | none official                  | first-class Yjs          |
| RichDoc model fit                | block JSON ≈ RichDoc           | JSONContent translation  |

Typing figures include CDP driver overhead per keystroke on both sides, so
the comparison is apples-to-apples and real-world latency is lower.

The Editor.js browser file logged all three measurements inside budget, but
the session's unsandboxed-browser allowance expired before the two
test-script defects (a `save()` timestamp comparison and a text-locator
focus) could be re-verified after their fixes. The fixes are committed in
the spike; one confirmation run in a healthy environment closes this out.
It does not affect the decision: the decided dimensions were measured for
both engines.

## Decision

Tiptap wins on runtime performance where it recurs (every long-plan open),
integration cost and collaboration optionality:

- 10x faster 1000-block mount (91.5 ms vs 899.8 ms) and 9x faster
  serialize (10.0 ms vs 87.2 ms) on the brief's own load case. Both pass
  the generous budgets, but Editor.js mounts every block eagerly with no
  virtualization story, while ProseMirror handles large documents
  routinely. Bytes cache; mount cost recurs.
- Read-only is native. The Editor.js spike needed an
  `isReadOnlySupported` retrofit across all 9 custom tools before read-only
  mounting worked at all — a real per-tool tax that D1 would pay again for
  all 32 block types, plus a per-tool sanitization audit (tools persist
  `innerHTML`).
- Yjs collaboration is first-class in Tiptap and a named B1
  consideration; Editor.js has no official story.
- `@876/ui` already ships Tiptap 3.31.3 (`rich-text-editor.tsx`), so the
  organization already carries Tiptap expertise and dependency weight.

Acknowledged Editor.js advantages: it passes the bundle budget (308.9 KiB
vs 440.9 KiB) and its block JSON maps 1:1 onto RichDoc blocks, while
Tiptap needs the proven JSONContent translation layer (`richDocToTiptap` /
`tiptapToRichDoc`, 6/6 + 7/7 green with stable IDs and URL-policy
enforcement). The user's Editor.js preference was considered and is
outweighed by the measured runtime gap and the Yjs path.

## Bundle exception and D1 mitigation

Tiptap's 440.9 KiB exceeds the agreed 350 KiB budget. These mitigations do
not constitute approval of the overage; the budget remains unchanged:

- D1 lazy-loads the editor behind a dynamic import; the weight lands on a
  cached chunk, never the initial plan route.
- The Link extension drags in linkifyjs (~40 KiB minified) for autolink.
  D1 replaces it with a minimal link mark and re-measures; target ≤
  400 KiB.
- F2 re-runs `spikes:bundle` against the production editor entry. If the
  trimmed production entry still exceeds 400 KiB, this decision is
  revisited before release.

## Consequences

- D1 builds the production editor and reader on Tiptap 3.31.3 with the
  spike's node/extension set (`spikes/tiptap/`) as the starting point and
  promotes only Tiptap packages from devDependencies.
- The `RichDocAdapter` boundary (A2) holds: native Tiptap JSON never
  leaves the adapter; persistence and rendering stay on RichDoc.
- Mobile controls, real-device (iOS Safari/WebView, Android Chrome) and
  IME evidence remain open gates for D1/F2. No emulation claims count.
- `packages/editor` (Editor.js, Notepad/other hosts) is untouched by this
  decision; Projects does not reuse its native JSON as canonical body.

## F2 addendum (2026-10-10)

Re-measured per the mitigation clause via
`pnpm --filter @876/projects-ui bundle:richdoc` (same esbuild method,
production `richdoc/editor.tsx` entry): **504.8 KiB**, still over both the
350 KiB budget and the 400 KiB revisit threshold. Composition is
engine-dominated — Tiptap core, ProseMirror view/model/transform, and
prosemirror-tables account for roughly 85% of minified bytes; D1's
linkifyjs removal already landed (custom `RichdocLink` mark). No single
import removal closes the ~105 KiB gap short of replacing the engine, so
F2 carries this as an **unresolved exception**: thresholds unchanged, no
goalpost revision. Standing mitigations verified: the editor loads only
through `React.lazy` (never the initial route), the static reader bundle
is 262 bytes with zero engine imports, and the reader/editor suites pass
on Chromium, WebKit, and Firefox (10 + 20 checks). A release decision must
either accept the cached-chunk overage explicitly or revisit the engine
choice; the comment profile reuses the same chunk and adds no separate
engine weight.

## Final review confirmation (2026-10-10)

Both executable spikes now pass their isolated commands: 16 conversion
tests and all 16 Chromium checks (6 Editor.js, 10 Tiptap). The spike configs
resolve their root from the config file so app tests are not collected.
Editor.js typing explicitly focuses its new paragraph, and its read-only
check inspects content because Editor.js disables `save()` in that mode.
Tiptap disables StarterKit's duplicate link and automatic trailing paragraph
to preserve the fixture's explicit block structure during undo and paste.
This closes the earlier confirmation-run gap; it does not close the bundle
or real-device release gates.
