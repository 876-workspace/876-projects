# B1 editor spikes (isolated, not production)

Two equivalent Plan-editor prototypes over the same RichDoc fixture and
adapter contract: Editor.js (`editorjs/`) and Tiptap (`tiptap/`). Neither is
imported by production code; the losing spike stays out of C/D integration
by construction.

## Run

```bash
pnpm --filter @876/projects-app test:spikes          # node conversion tests
pnpm --filter @876/projects-app test:spikes:browser  # headless Chromium
pnpm --filter @876/projects-app spikes:bundle        # minified bundle bytes
```

## Scope

Both spikes cover the same subset: paragraph, heading, bulleted/numbered
lists, tasks, quote, divider, callout, code, table, image, mention and
Issue/Phase/Software Entity references, plus reorder, insertion, conversion,
read-only rendering and revision serialization with stable IDs.

Custom tools and extensions:

- Editor.js: stock paragraph/header/list plus minimal custom tools for quote,
  callout, code, divider, table, image, reference, dependency, mermaid and
  mention (inline). Upstream stock tools exist for quote/code/delimiter/table;
  the spike implements the equivalent RichDoc subset directly. Every
  custom tool opts into `isReadOnlySupported`; Editor.js has no built-in
  undo/redo (a production Editor.js editor would need custom history).
- Tiptap: StarterKit (headings 1-3) plus table/image/link extensions, task
  list/item from `@tiptap/extension-list`, custom mention, reference,
  dependency, callout and mermaid nodes, `RichdocIds` (`richdocId` global
  attribute for stable IDs), `SpikeBlockMeta` (attribution, filename,
  captions, cell alignment), `SpikeMove` (Alt+Arrow block reorder) and
  `SpikeSlash` (minimal `/` menu). Link targets are filtered through the
  RichDoc URL policy; undo/redo is native history.

## Budgets (agreed before measuring)

| Check                        | Budget                                 |
| ---------------------------- | -------------------------------------- |
| Typing p95 per char          | <= 100 ms (Chromium)                   |
| Spike-doc round-trip convert | <= 50 ms                               |
| 1000-block load + serialize  | <= 5000 ms load, <= 2000 ms round-trip |
| Engine bundle (minified)     | <= 350 KB                              |

Results and the full evidence matrix live in the ADR at
`docs/architecture/033-projects-rich-editor-engine.md`.
