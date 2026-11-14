---
size: medium
parent: 08-reader
dependsOn:
  - 02-templates-and-page-kinds
scopePaths:
  - src/features/docs
  - src/app/(app)/projects/[projectId]/docs
forbiddenPaths:
  - apps/api
  - sdk
---

# Phase 8a: Feature-first pages

Size: M. Worker: Gemini Flash High. Parent: `08-reader.md`. Depends on: Phase 2.

## Goal

A reader who opens a feature page sees, in order: what it does in plain words, how to use it, the rules it follows with a link to each, and what it is built on with a link to each; and each Application has one Reference entry. Proven by the web tests below.

## Confirm first (orchestrator, before launch)

- How a unit page is rendered: which component in `src/features/docs/components/` renders fields (`docs-fields.tsx`), sections (`docs-section-body.tsx`) and the page frame (`docs-shell.tsx`), and in what order fields and sections appear today. Describe it here in five lines.
- How navigation is built: `src/features/docs/docs-tree.ts` and `docs-unit-nav.tsx`, and whether it follows the Software map (entity parents) or the archetype category groups.
- How a unit key in a field (for example in `businessRules` or `dependsOn`) is turned into a link today, if at all.
- The data a page receives: whether the page loader already has the linked pages' titles and summaries, or whether one read must be added to `listPageTitles` / `findPageSummary` (`apps/api/src/modules/docs/docs.reads.ts`). If a read must be added, it is added in this brief and `apps/api/src/modules/docs/docs.reads.ts` joins the scope.

## Context

- The `feature` template after Phase 2: `purpose`, `actors`, `entryPoints`, `behaviour`, `preconditions`, `options`, `effects`, `businessRules`, `permissions`, `failures`, `dependsOn`, `limits`, `variants`, `related`, `checkItWorks`, `examples`; sections `In plain words`, `How to use it`, `How it works`, `Options`, `Rules`, `What it changes`, `When it fails`, `Limits`, `Check it works`, `Related`.
- `businessRules` holds unit keys of `business-rule` pages. `dependsOn` holds entity or unit keys.
- Labels: `plans/progressive-documentation-standard/guidance/agent-text.md` §6. Use `In plain words` and `Reference` from there.
- `.agents/rules/frontend/index.md`: read the rows for components, UI copy and theme.

## Steps

1. **Plain words first.** For every page whose template has a `purpose` field (`feature`, `overview`, `workflow`, `business-rule`, `ui-surface`): render `purpose` directly under the title, as body text under the label `In plain words`, before any other field or section. Do not show it again in the field table.
2. **Feature page order.** After the purpose: entry points (grouped by `type`, each with its `label`), then behaviour, then options, then a block **The rules it follows**, then a block **What it is built on**, then effects, failures, limits, check it works, related. Fields that are absent or empty are not shown.
3. **The rules it follows.** One row per unit key in `businessRules`: the rule page's title, its `rule` sentence, a status badge (`specified`, `observed`, `undefined`), and a link to the page. A key with no page shows the key and "Not documented yet".
4. **What it is built on.** One row per key in `dependsOn`: the entity or page name, its kind label from `softwareKindLabel`, its one-line summary and a link.
5. **Reference entry.** In the navigation of each Application, one entry `Reference` that lists that Application's reference pages (kinds `endpoint`, `sdk-resource`, `sdk-method`, `symbol`, `data-model`, `event`, `cli-command`, `config`, `error`, `component`, `permissions`, `metric`, `analytics-report`), grouped by their owning entity. It is navigation only: no page kind and no stored grouping. Reference pages stay reachable from the entity they belong to.
6. No label, heading, class name or identifier contains the word "layer".

## Tests

- A feature page with a purpose and two rules renders `In plain words` before `How to use it`, and the rules block with both rule sentences and their status badges.
- A feature page written with the old template (string `entryPoints`, no `options`) renders without error and shows no empty blocks.
- A rule key with no page renders "Not documented yet".
- The navigation of an Application with one endpoint page has a `Reference` entry containing it.

## Verification

```bash
pnpm exec vitest run src/features/docs
pnpm exec eslint src/features/docs
git diff -U0 -- src/features/docs | grep -i '^+.*layer'
```

The last command prints nothing.

## Report

`plans/progressive-documentation-standard/reports/08a-feature-first-pages-report.md`.
