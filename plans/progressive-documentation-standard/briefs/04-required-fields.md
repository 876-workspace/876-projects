---
size: medium
dependsOn:
  - 03-depth-preference-and-rules
scopePaths:
  - sdk/src/docs-templates.ts
  - sdk/src/docs-templates.test.ts
  - sdk/src/docs-rules.ts
  - sdk/src/types/docs-units.ts
  - apps/api/src/modules/docs/docs.units.ts
  - apps/api/src/modules/docs/docs.requirements.ts
  - apps/api/src/modules/docs/docs.requirements.repository.ts
  - mcp/src/docs-unit-tools.ts
forbiddenPaths:
  - apps/api/prisma
---

# Phase 4: Required fields

Size: M. Worker: Gemini Flash High. Depends on: Phase 3. Not split.

## Goal

A page that lacks a field its depth requires is saved, reported, and does not close its documentation requirement. Proven by the SDK and API tests below.

## Confirm first (orchestrator, before launch)

- Where a published unit's `fields` are stored and how `evaluateRequirements` can read them. `apps/api/src/modules/docs/docs.requirements.ts` line 30 decides coverage from `page.unitStatus` only; name here the column or revision that holds the fields and the repository function that loads pages for evaluation.
- The shape `writeUnits` (`docs.units.ts` line 364) returns per unit.

## Context

- `sdk/src/docs-templates.ts`: `DOCS_TEMPLATES`, `DocsTemplateField.level`, `docsDepthRank` (Phase 2).
- `sdk/src/types/docs-units.ts`: `docsUnitInputSchema`; `fields` is `z.record(z.string(), z.unknown())`.
- `apps/api/src/modules/docs/docs.requirements.ts`: `evaluateRequirements` (line 37) and the coverage test at line 30 (`page.unitStatus !== 'stub' && page.unitStatus !== 'stale'`).
- `plans/progressive-documentation-standard/guidance/agent-text.md` §3 (`docs_write` result lines) and §4 (`DOCS_MESSAGES` addition `incompleteFields` only).

## Decisions that apply

- **D07**: "`docs_write` always saves the page. Its result lists the missing fields per unit… A page with missing fields… does not resolve a docs requirement… An empty array is accepted… Pages written before this change are evaluated the same way, but only when their source changes or in a documentation Run."
- **D17**: nothing here blocks work.

## Contracts

```ts
// sdk/src/docs-templates.ts
export function missingDocsFields(
  kind: DocsUnitKind,
  fields: Record<string, unknown>,
  depth: DocsDepth
): string[]
```

A field required at `depth` is missing when its key is absent, or its value is `null`, `undefined`, a string that is empty after trimming, or a string that matches `/^(unknown|n\/?a|tbd|todo)\.?$/i`. An array, including an empty one, is present. An object is present. The result keeps template order.

The unit result of `docs_write` gains `missingFields: string[]`. The requirement and gap state `incomplete` is added wherever page states are typed.

## Steps

1. Add `missingDocsFields` to `sdk/src/docs-templates.ts`.
2. `writeUnits`: after saving each unit, compute `missingDocsFields(unit.kind, unit.fields, depth)` with the project's effective depth (the same read as Phase 3) and return it on the unit result. Never reject a unit for missing fields.
3. `evaluateRequirements`: a page covers a requirement only when its status is neither `stub` nor `stale` **and** `missingDocsFields(page.unitKind, page.fields, depth)` is empty. When it is not empty, the requirement stays open with the state `incomplete` and carries the field names. Load the fields through the repository function named under "Confirm first"; do not add a second query path.
4. Add `incompleteFields` to `DOCS_MESSAGES` from `guidance/agent-text.md` §4.
5. `mcp/src/docs-unit-tools.ts`: the `docs_write` text result is the first line of §3 (`Published {n} pages as drafts.`) followed by one line per unit with missing fields, exactly as §3 gives it. The `docs_check` text lists an `incomplete` requirement with its field names.

## Tests

- `sdk/src/docs-templates.test.ts`:
  - `missingDocsFields('feature', { purpose: 'x', actors: [], entryPoints: [], behaviour: ['y'] }, 'basic')` is `[]`;
  - the same fields at `standard` return the standard fields in template order, starting with `preconditions`;
  - `{ purpose: '  ' }` and `{ purpose: 'unknown' }` both report `purpose`;
  - `{ variants: [] }` does not report `variants` at `extensive`.
- API, `docs.requirements` tests: a draft `feature` page without `behaviour` leaves its requirement open with state `incomplete` at every depth; a page without `checkItWorks` covers the requirement at `standard` and leaves it `incomplete` at `extensive`.
- `writeUnits` returns `missingFields` and still creates the page.

## Verification

```bash
pnpm --filter @876/projects exec vitest run src/docs-templates.test.ts
pnpm --filter @876/projects-api exec vitest run src/modules/docs
pnpm --filter @876/projects-mcp exec vitest run src/docs-unit-tools.test.ts
cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit
```

## Report

`plans/progressive-documentation-standard/reports/04-required-fields-report.md`.
