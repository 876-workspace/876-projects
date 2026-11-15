---
size: medium
dependsOn:
  - 01-definitions-and-guide
scopePaths:
  - sdk/src/docs-templates.ts
  - sdk/src/docs-templates.test.ts
  - apps/api/src/modules/docs/docs.unit-entity.ts
  - apps/api/src/modules/docs/__tests__/docs.unit-entity.test.ts
  - src/features/docs/components/docs-fields.tsx
  - src/features/docs/docs-units.ts
forbiddenPaths:
  - apps/api/prisma
  - sdk/src/docs-rules.ts
---

# Phase 2: Templates and page kinds

Size: M. Worker: Gemini Flash High. Depends on: Phase 1; definitions plan Phase 2 (`DOCS_UNIT_ENTITY_SHAPE`). Not split.

## Goal

Every template field says the lowest depth at which it is required; the `feature`, `overview` and `architecture` templates are the new ones; four page kinds exist and map to entities; one table says which interface pages each kind of software has. Proven by the SDK, API and web tests below.

## Confirm first (orchestrator, before launch)

- `DOCS_UNIT_ENTITY_SHAPE` exists in `sdk/src/docs-templates.ts` and `entityShapeForUnit` reads it (definitions plan Phase 2).
- No database constraint limits `DocsPage.unitKind` to a fixed list: `grep -rn "unit_kind" apps/api/prisma/migrations | grep -i check`. If one exists, this brief needs a migration and goes to the Sonnet worker.
- Every place that reads `DocsTemplateField.required`: `grep -rn "\.required" sdk/src/docs-templates.ts apps/api/src/modules/docs mcp/src src/features/docs`. List them in this brief's Context.
- `guidance/documentation-standard.md` has §6.9 (levels and descriptions for the remaining templates), written in Phase 0.
- How `docs-fields.tsx` renders a field whose value is an array of objects.
- Wave 0 is merged (D33). Phase 15 added `section` to `DocsTemplateField` and a `FIELD_SECTIONS` map beside `template()`, and `template()` throws when a field has no home: give every field of the rewritten `feature`, `overview` and `architecture` templates and of the four new kinds a `section` that is one of its template's `sections`, and update `FIELD_SECTIONS` for fields whose names do not match a section. Phase 16a added `DOCS_SETS` with a test that every kind maps to one set: add `quickstart` to `get-started`, `runbook` to `guides`, and `permissions` and `ui-surface` to `knowledge-base`. Phase 15 added `DOCS_KIND_LABELS` (`sdk/src/docs-vocabulary.ts`): add the four labels from `guidance/agent-text.md` §6.3. Write these three additions into this brief's Steps before launch.

## Context

- `sdk/src/docs-templates.ts`: `DOCS_UNIT_KINDS` (line 5), `DocsTemplateField` (line 29), `FieldSpec` and `template()` (lines 49–77), `DOCS_TEMPLATES` (line 78), `compactDocsTemplate` (line 478), `DOCS_PROJECT_TYPES` (line 494).
- A field spec today is a bare type (`'string'`) or `[type, description]`. `template()` sets `required: true` on every field.
- `plans/progressive-documentation-standard/guidance/documentation-standard.md` §5 (depth table) and §6 (templates). Field lines there are `name: type | level | description`.

## Decisions that apply

- **D06**: "Every template field gains `level`: the lowest depth at which it is required. `DocsTemplateField.required` is replaced by `level`."
- **D05**: the `feature`, `overview` and `architecture` templates are replaced; `workflow` and `business-rule` gain a first field `purpose` and a first section "In plain words". "Stored pages are not rewritten."
- **D04**: four kinds: `ui-surface` (creates a `ui-surface` entity), `permissions`, `runbook`, `quickstart` (attach to the owner).
- **D23**: the interface table is exported as `DOCS_INTERFACE_KINDS`.
- **D01**: no layer is named anywhere.

## Contracts

```ts
export const DOCS_DEPTHS = ['basic', 'standard', 'extensive'] as const
export type DocsDepth = (typeof DOCS_DEPTHS)[number]
export function docsDepthRank(depth: DocsDepth): number   // 0, 1, 2

export interface DocsTemplateField {
  name: string
  type: string
  level: DocsDepth
  description: string
}

type FieldSpec =
  | string                                                    // level standard, generic description
  | readonly [type: string, description: string]              // level standard
  | readonly [type: string, level: DocsDepth, description: string]

export const DOCS_INTERFACE_KINDS: Record<DocsProjectType, readonly DocsUnitKind[]>
```

A bare or two-part spec has level `standard`, except a field named `example` or `examples`, which has level `extensive`.

`DOCS_INTERFACE_KINDS`:

```ts
{
  'web-app': ['ui-surface', 'endpoint'],
  'mobile-desktop': ['ui-surface', 'endpoint'],
  'service-api': ['endpoint', 'event'],
  'library-sdk': ['sdk-resource', 'sdk-method', 'symbol'],
  'ui-kit': ['component'],
  cli: ['cli-command'],
  'game-engine': ['symbol', 'integration', 'config'],
  embedded: ['symbol', 'integration', 'config'],
  'data-pipeline': ['job', 'data-model'],
  infrastructure: ['runbook', 'config'],
}
```

## Steps

1. Add `DOCS_DEPTHS`, `DocsDepth`, `docsDepthRank`. Replace `required` with `level` in `DocsTemplateField` and in `template()`, using the rule above. Update every reader of `.required` listed under "Confirm first": a field is required at depth `d` when `docsDepthRank(field.level) <= docsDepthRank(d)`.
2. Append `'ui-surface'`, `'permissions'`, `'runbook'`, `'quickstart'` to `DOCS_UNIT_KINDS`.
3. Replace the `feature`, `overview` and `architecture` templates with §6.1, §6.2 and §6.3: fields in the order given, each as `[type, level, description]`; sections, purpose and exhibits as given. `modeledOn` stays as it is.
4. Add templates `ui-surface` (mode `explanation`), `permissions` (mode `reference`), `runbook` (mode `runbook`), `quickstart` (mode `tutorial`) from §6.4–§6.7. `modeledOn`: `'Screen inventory'`, `'Role and permission matrix'`, `'SRE runbooks'`, `'Stripe quickstarts'`.
5. In `workflow` and `business-rule`, add the field `purpose` first and the section `In plain words` first, and set the levels of §6.8. Apply §6.9 to the remaining templates.
6. `compactDocsTemplate(kind)` gains an optional second parameter `depth: DocsDepth = 'extensive'` and lists only the fields required at that depth.
7. Add to `DOCS_UNIT_ENTITY_SHAPE`: `'ui-surface': { creates: { kind: 'ui-surface', profile: 'ui-surface' } }`, and `permissions`, `runbook`, `quickstart` as `{ attachesTo: 'owner' }`.
8. Add `DOCS_INTERFACE_KINDS`.
9. Web: where `src/features/docs/docs-units.ts` or `docs-fields.tsx` has a table keyed by page kind, add the four kinds. Make `docs-fields.tsx` render `entryPoints` both as strings (pages written before this change) and as `{type,label,source}` objects.

## Tests

- `sdk/src/docs-templates.test.ts`: every kind in `DOCS_UNIT_KINDS` has a template; every field has a level in `DOCS_DEPTHS` and a non-empty description that does not contain "observed … contract"; `feature` has sixteen fields and `purpose`, `actors`, `entryPoints`, `behaviour` are `basic`; `checkItWorks` is `extensive`; `compactDocsTemplate('feature', 'basic')` lists four fields; `DOCS_INTERFACE_KINDS` has a key for every `DOCS_PROJECT_TYPES` value and every value is a page kind.
- `docs.unit-entity.test.ts`: a `ui-surface` unit with no owner creates a `ui-surface` entity; a `runbook` unit with no owner and no container entity fails with `projects/docs-unit-owner-not-found`.
- Web: a `feature` page with string `entryPoints` and one with object `entryPoints` both render.

## Verification

```bash
pnpm --filter @876/projects exec vitest run src/docs-templates.test.ts
pnpm --filter @876/projects-api exec vitest run src/modules/docs/__tests__/docs.unit-entity.test.ts
pnpm exec vitest run src/features/docs
cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit
grep -rn "required: true" sdk/src/docs-templates.ts
```

The last command prints nothing.

## Report

`plans/progressive-documentation-standard/reports/02-templates-and-page-kinds-report.md`.
