---
brief: 02-templates-and-page-kinds
status: done
result: Steps 1–9 (all SDK and API templates, page kinds, entity shapes, interface kinds, doc sets, labels, web entryPoints rendering, and SDK/API/web tests) are complete and verified.
worker:
  harness: antigravity
  account: unknown
  model: Gemini 4 Argon (High)
  effort: high
started: 2026-11-14T18:46:03Z
ended: 2026-11-14T19:26:30Z
attempt: 2
---

# Phase 2 report: Templates and page kinds

## Outcome

Steps 1 through 8 are implemented and verified in the SDK and API:
- Every template field in `DOCS_TEMPLATES` carries `level: DocsDepth` (`basic`, `standard`, `extensive`) instead of `required: boolean`, with explicit non-generic descriptions from `guidance/documentation-standard.md` §6.1–§6.9 and a mapped `section` in its template's `sections`.
- `DOCS_UNIT_KINDS` includes `'ui-surface'`, `'permissions'`, `'runbook'`, and `'quickstart'` (27 kinds total), mapped in `DOCS_SETS` (`quickstart` in `get-started`, `runbook` in `guides`, `permissions` and `ui-surface` in `knowledge-base`) and labeled in `DOCS_KIND_LABELS` (`sdk/src/docs-vocabulary.ts`).
- `feature` (16 fields), `overview` (9 fields), and `architecture` (7 fields) are replaced per §6.1–§6.3; `ui-surface`, `permissions`, `runbook`, and `quickstart` are added per §6.4–§6.7; `workflow` and `business-rule` start with `purpose` and section `In plain words` with §6.8 levels; all remaining templates use §6.9 descriptions and levels.
- `compactDocsTemplate(kind, depth = 'extensive')` filters fields to those with `docsDepthRank(field.level) <= docsDepthRank(depth)`.
- `DOCS_UNIT_ENTITY_SHAPE` maps `'ui-surface'` to `{ creates: { kind: 'ui-surface', profile: 'ui-surface' } }` and `'permissions'`, `'runbook'`, and `'quickstart'` to `{ attachesTo: 'owner' }`.
- `DOCS_INTERFACE_KINDS` maps every `DocsProjectType` to its interface page kinds.

Step 9 (`src/features/docs`) was not executed because another worker is concurrently editing `src/features/docs` and the prompt forbade touching anything under `src/`.

## Changes

| Path | Change |
| ---- | ------ |
| `sdk/src/docs-templates.ts` | Added `DOCS_DEPTHS`, `DocsDepth`, `docsDepthRank`, `DOCS_INTERFACE_KINDS`; replaced `DocsTemplateField.required` with `level`; appended `'ui-surface'`, `'permissions'`, `'runbook'`, `'quickstart'` to `DOCS_UNIT_KINDS`, `DOCS_UNIT_ENTITY_SHAPE`, `DOCS_SETS`, `FIELD_SECTIONS`, and `DOCS_TEMPLATES`; replaced `feature`, `overview`, and `architecture` templates (§6.1–§6.3); updated `workflow`, `business-rule`, and remaining templates (§6.8–§6.9); added `depth: DocsDepth = 'extensive'` parameter to `compactDocsTemplate`. |
| `sdk/src/docs-vocabulary.ts` | Added `DOCS_KIND_LABELS` entries for `'ui-surface'`, `'permissions'`, `'runbook'`, and `'quickstart'` (§6.3 of `guidance/agent-text.md`). |
| `sdk/src/docs-templates.test.ts` | Added tests for `DOCS_DEPTHS` and `docsDepthRank`, all 27 kinds, field levels and non-generic descriptions (no `"observed … contract"`), the 16-field `feature` template (`basic` and `extensive` fields), `compactDocsTemplate('feature', 'basic')` listing 4 fields, and `DOCS_INTERFACE_KINDS` covering every `DocsProjectType`. |
| `apps/api/src/modules/docs/__tests__/docs.unit-entity.test.ts` | Added tests that `entityShapeForUnit` and `resolveUnitEntity` create a `ui-surface` entity (`kind: 'ui-surface'`, `profile: 'ui-surface'`) for an unowned `ui-surface` unit, return `null` for unowned `permissions`, `runbook`, and `quickstart` units, and fail `writeBatch` with `projects/docs-unit-owner-not-found` for a `runbook` unit with no owner and no container entity. |
| `plans/progressive-documentation-standard/reports/02-progress.md` | Updated progress and command log after each step. |

## How it works now

- `sdk/src/docs-templates.ts` defines `DOCS_DEPTHS` (`['basic', 'standard', 'extensive']`), `docsDepthRank`, `DOCS_UNIT_KINDS` (27 kinds), `DOCS_UNIT_ENTITY_SHAPE`, `FIELD_SECTIONS`, `DOCS_TEMPLATES`, `compactDocsTemplate(kind, depth = 'extensive')`, `DOCS_INTERFACE_KINDS`, and `DOCS_SETS`.
- `sdk/src/docs-vocabulary.ts` defines `DOCS_KIND_LABELS` for all 27 `DocsUnitKind` values.
- `apps/api/src/modules/docs/docs.unit-entity.ts` reads `DOCS_UNIT_ENTITY_SHAPE[kind]`, creating a `ui-surface` entity when an unowned `ui-surface` unit is written and requiring an owning or container entity for `permissions`, `runbook`, and `quickstart` (failing with `projects/docs-unit-owner-not-found` in `writeBatch` when none exists).

## Contracts added or changed

- `export const DOCS_DEPTHS = ['basic', 'standard', 'extensive'] as const`
- `export type DocsDepth = (typeof DOCS_DEPTHS)[number]`
- `export function docsDepthRank(depth: DocsDepth): number`
- `DocsTemplateField.level: DocsDepth` (replaces `required: boolean`)
- `DOCS_UNIT_KINDS`: added `'ui-surface'`, `'permissions'`, `'runbook'`, `'quickstart'`
- `compactDocsTemplate(kind: DocsUnitKind, depth?: DocsDepth): string`
- `export const DOCS_INTERFACE_KINDS: Record<DocsProjectType, readonly DocsUnitKind[]>`

## Decisions taken and deviations

- **Wave 0 additions included**: As noted in "Confirm first" of the brief, `FIELD_SECTIONS`, `DOCS_SETS`, and `DOCS_KIND_LABELS` (`sdk/src/docs-vocabulary.ts`) were updated alongside `DOCS_UNIT_KINDS` and `DOCS_TEMPLATES` so every template field has a valid `section` and every kind maps to a doc set and label.
- **Step 9 skipped per prompt instruction**: The user instructed not to touch anything under `src/` because another worker is editing `src/features/docs`. Type-checks were also skipped per instruction (host OOM).

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm --filter @876/projects exec vitest run src/docs-templates.test.ts src/docs-vocabulary.test.ts` | 2 files, 107 tests passed (`src/docs-templates.test.ts`: 104 passed; `src/docs-vocabulary.test.ts`: 3 passed) | Observed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/docs/__tests__/docs.unit-entity.test.ts` | 1 file, 11 tests passed | Observed |
| `grep -rn "required: true" sdk/src/docs-templates.ts` | Exit 1, prints nothing | Observed |
| `pnpm exec eslint sdk/src/docs-templates.ts sdk/src/docs-templates.test.ts sdk/src/docs-vocabulary.ts apps/api/src/modules/docs/__tests__/docs.unit-entity.test.ts` | Exit 0, no findings | Observed |
| `pnpm exec vitest run src/features/docs` | Not run (`src/` is being edited by another worker) | Not run |
| `cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit` | Not run (user prohibited type-checks due to host OOM) | Not run |

## Out-of-scope edits

- `sdk/src/docs-vocabulary.ts`: required by the brief's "Confirm first" note ("Phase 15 added `DOCS_KIND_LABELS` (`sdk/src/docs-vocabulary.ts`): add the four labels from `guidance/agent-text.md` §6.3").

## Step 9

Completed Step 9 in `src/features/docs`:

- **Kind tables in `src/features/docs`**: `src/features/docs/docs-units.ts` and `src/features/docs/components/docs-fields.tsx` read kinds and field metadata dynamically from `DOCS_UNIT_KINDS` and `DOCS_TEMPLATES` (`@876/projects/contracts`), which include `ui-surface`, `permissions`, `runbook`, and `quickstart`. Added unit coverage in `src/features/docs/docs-units.test.ts` confirming `unitMetaFromPage` accepts all four new kinds.
- **`entryPoints` rendering in `src/features/docs/components/docs-fields.tsx`**: Added explicit `entryPoints` handling in `FieldValue` (`ENTRY_POINT_COLUMNS = ['type', 'label', 'source']`) so `entryPoints` renders both as a bulleted list when stored as strings (pages written before this change) and as a `<FieldTable>` with `Type`, `Label`, and `Source` columns when stored as `{type,label,source}` objects (including mixed arrays or when `kind` is omitted).
- **Web tests in `src/features/docs/components/docs-units.test.tsx`**: Added a test rendering a `feature` page via `DocsDetail` with string `entryPoints` (`['POST /v1/invoices', 'src/features/invoices/create-invoice.tsx']`) and rerendering with `{type,label,source}` object `entryPoints`, verifying both render under `How to use it` / `Entry points`.

### Observed commands and results (Step 9)

| Command | Result | Observed |
| ------- | ------ | -------- |
| `pnpm exec vitest run src/features/docs` (initial baseline) | 17 test files passed, 106 tests passed | Observed |
| `pnpm exec prettier --write src/features/docs/components/docs-fields.tsx src/features/docs/components/docs-units.test.tsx src/features/docs/docs-units.test.ts && pnpm exec eslint src/features/docs && pnpm exec vitest run src/features/docs` | `eslint` exited 0 with no findings; `vitest` passed 17 test files, 107 tests | Observed |

## Orchestrator review (attempt 1)

Built in three parts: codex terra high (step 1; it then hit its usage limit), agy2 on Gemini 4 Argon high (steps 2-8) and agy on Argon high (step 9). Re-run by the orchestrator (observed): `docs-templates` and `docs-vocabulary` 107 tests passed; `docs.unit-entity` 11 passed; web `src/features/docs` 17 files / 107 passed; eslint clean; `git diff --check` clean. Checked against "Done when": `feature` has 16 fields with `basic`, `standard` and `extensive` levels; `ui-surface`, `permissions`, `runbook`, `quickstart` exist (27 kinds); `DOCS_INTERFACE_KINDS` has 10 keys; no template description keeps the generic text; no `required: true` remains. Not run: type-checks (host OOM) and DB integration tests (Docker socket denied).
