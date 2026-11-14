# Phase 2 progress

Done: steps 1–9. Added depth constants and ranking, replaced template field `required` with `level`, and covered explicit and default levels. Appended `ui-surface`, `permissions`, `runbook` and `quickstart` to `DOCS_UNIT_KINDS`, updated `DOCS_SETS` and `DOCS_KIND_LABELS`, replaced `feature`, `overview` and `architecture` (§6.1–§6.3), added `ui-surface`, `permissions`, `runbook` and `quickstart` (§6.4–§6.7), updated `workflow` and `business-rule` plus §6.8–§6.9 levels and descriptions, added `depth: DocsDepth = 'extensive'` to `compactDocsTemplate`, updated `DOCS_UNIT_ENTITY_SHAPE` and `docs.unit-entity.test.ts`, added `DOCS_INTERFACE_KINDS` and full SDK template tests, and completed step 9 in `src/features/docs` (`entryPoints` rendering for both string and `{type,label,source}` object items, unit kind coverage for the four new kinds, and web tests).

In progress: none.

Remaining: none.

Commands and results:

- `rg -n 'DOCS_UNIT_ENTITY_SHAPE|type FieldSpec|interface DocsTemplateField|function template|\.required|DOCS_DEPTHS' sdk/src/docs-templates.ts apps/api/src/modules/docs mcp/src src/features/docs` — passed; identified the entity mapping and unrelated required uses.
- `rg -in 'unit_kind.*check|check.*unit_kind' apps/api/prisma/migrations` — exit 1, no matches.
- `rg -n '^### 6\.9|^## 6\.9|^### 6\.' plans/progressive-documentation-standard/guidance/documentation-standard.md; rg -n 'entityShapeForUnit|DOCS_UNIT_ENTITY_SHAPE' apps/api/src/modules/docs/docs.unit-entity.ts sdk/src/docs-templates.ts` — passed; section 6.9 and entity mapping exist.
- `sed -n '1,125p' sdk/src/docs-templates.ts; rg -n '\.required' sdk/src/docs-templates.test.ts mcp/src apps/api/src/modules/docs src/features/docs` — passed; inspected existing fields and readers.
- `sed -n '645,684p' src/features/docs/components/docs-reference.tsx; rg -n 'required:' sdk/src/docs-templates.ts; rg -n 'required|template\(' sdk/src/docs-templates.test.ts | head -35; sed -n '175,225p' sdk/src/docs-templates.ts` — passed; web field is a reference schema field.
- `sed -n '220,260p' sdk/src/docs-templates.ts; rg -n 'field\.required|\.fields.*required|DocsTemplateField' --glob '!src/**' --glob '!pnpm-lock.yaml' | head -80` — passed; inspected the constructor and broader references.
- `head -90 sdk/src/docs-templates.test.ts` — passed; inspected test conventions.
- `git diff sdk/src/docs-templates.ts sdk/src/docs-templates.test.ts` — passed; verified step 1 changes.
- `pnpm --filter @876/projects exec vitest run src/docs-templates.test.ts src/docs-vocabulary.test.ts && pnpm --filter @876/projects-api exec vitest run src/modules/docs/__tests__/docs.unit-entity.test.ts` (after step 2) — passed; 2 SDK files (105 tests) and 1 API file (9 tests).
- `pnpm --filter @876/projects exec vitest run src/docs-templates.test.ts` (after steps 3, 4, 5, 6) — passed; 1 file (102 tests).
- `pnpm --filter @876/projects-api exec vitest run src/modules/docs/__tests__/docs.unit-entity.test.ts` (after step 7) — passed; 1 file (11 tests).
- `pnpm exec prettier --write sdk/src/docs-templates.ts sdk/src/docs-templates.test.ts sdk/src/docs-vocabulary.ts apps/api/src/modules/docs/__tests__/docs.unit-entity.test.ts && pnpm --filter @876/projects exec vitest run src/docs-templates.test.ts src/docs-vocabulary.test.ts && pnpm --filter @876/projects-api exec vitest run src/modules/docs/__tests__/docs.unit-entity.test.ts` (after step 8) — passed; 2 SDK files (107 tests) and 1 API file (11 tests).
- `grep -rn "required: true" sdk/src/docs-templates.ts` — exit 1, no output.
- `pnpm exec eslint sdk/src/docs-templates.ts sdk/src/docs-templates.test.ts sdk/src/docs-vocabulary.ts apps/api/src/modules/docs/__tests__/docs.unit-entity.test.ts` — passed.
- `pnpm exec vitest run src/features/docs` (initial baseline) — passed; 17 files (106 tests).
- `pnpm exec prettier --write src/features/docs/components/docs-fields.tsx src/features/docs/components/docs-units.test.tsx src/features/docs/docs-units.test.ts && pnpm exec eslint src/features/docs && pnpm exec vitest run src/features/docs` (after step 9) — passed; 17 files (107 tests), eslint exit 0.
