---
size: medium
parent: 08-reader
dependsOn:
  - 08c-coverage-view
  - 06a-typedoc-generator
scopePaths:
  - src/features/docs
forbiddenPaths:
  - apps/api
  - sdk
---

# Phase 8d: Reference layout

Size: M. Worker: Gemini Flash High. Parent: `08-reader.md`. Depends on: 08c and 06a accepted.

## Goal

A reference page for something callable shows its description, parameters with types, return value and errors in the centre, and the call with an example and its result on the right, the way Stripe's reference does; an object page shows its attributes in the centre and one example on the right. Proven by the web tests below.

## Confirm first (orchestrator, before launch)

- What `src/features/docs/components/docs-reference.tsx`, `docs-code-panel.tsx` and `docs-api-explorer.tsx` render today, for which page kinds, and from which fields. Describe each in three lines here. This brief changes only what differs from the layout below, and reuses these components.
- The field names of `endpoint`, `sdk-method`, `sdk-resource`, `symbol`, `cli-command` and `data-model` after Phase 2 (and §6.9). List them here.

## Context

- `plans/progressive-documentation-standard/decisions/D25-reference-reads-like-stripe.md`: the layout table.
- Known fields: `endpoint`: `method`, `path`, `auth`, `permissions`, `dataScope`, `params`, `requestBody`, `responses`, `errors`, `sideEffects`, `example`. `sdk-method`: `resource`, `signature`, `parameters`, `returns`, `errors`, `examples`, `since`. `sdk-resource`: `name`, `package`, `description`, `object`, `methods`, `events`.
- `.agents/rules/frontend/index.md`: the rows for components, layout and theme.

## Decisions that apply

- **D25**: "Every reference page for something callable (`endpoint`, `sdk-method`, `symbol`, `cli-command`) has the same two-column layout on wide screens… On a narrow screen the right column follows each block it belongs to… The layout is built from template fields… No new field is needed."
- **D01**: no layer is named.

## Steps

1. **Callable pages** (`endpoint`, `sdk-method`, `symbol`, `cli-command`). Centre column, in order: the page title as a caller says it; the description; a parameters list where each parameter shows its name, its type, `required` or `optional`, its default when it has one, and its meaning, with nested fields (names containing a dot) indented under their parent; the return value with its type and meaning; the errors with their code and when each occurs. Right column, sticky while its block is in view: the call (for `endpoint`, method and path; otherwise the signature); the first example; the response or return value of that example.
2. **Object pages** (`sdk-resource`, `data-model`). Centre: the description and every attribute with its type and meaning. Right: one example of the object.
3. **Narrow screens.** Below the reader's existing two-column breakpoint, each right-column block is rendered directly after the centre block it belongs to.
4. **Order within a resource.** Where the reader lists a resource's pages together, the order is: the object page, then methods named create, retrieve, update, list, delete, then the rest alphabetically.
5. **Missing parts.** A page with no example shows no right column and the centre uses the full width. A generated page whose description has not been written shows `Not documented yet` in its place.
6. The trust line (08b) stays above both columns. Use the existing code panel for every code block.

## Tests

- An `sdk-method` page with two parameters, one nested, renders the nested one indented and shows `required` and `optional` correctly; the signature and the example render in the right column.
- An `endpoint` page renders its method and path in the right column and its errors in the centre.
- An `sdk-resource` page renders its attributes in the centre and its example on the right.
- A page with no example renders one column.
- A resource's pages are listed in the order object, create, retrieve, update, list, delete, others.

## Verification

```bash
pnpm exec vitest run src/features/docs
pnpm exec eslint src/features/docs
```

## Report

`plans/progressive-documentation-standard/reports/08d-reference-layout-report.md`.
