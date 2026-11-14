---
size: medium
dependsOn:
  - 01-vocabulary-and-kinds
scopePaths:
  - sdk/src/docs-templates.ts
  - sdk/src/docs-templates.test.ts
  - apps/api/src/modules/docs/docs.unit-entity.ts
  - apps/api/src/modules/docs/docs.init.ts
  - apps/api/src/modules/docs/__tests__
  - apps/api/src/modules/software/software.seed.ts
  - apps/api/src/http/errors.ts
  - apps/api/prisma/migrations
forbiddenPaths:
  - apps/api/prisma/schema
---

# Phase 2: One mapping for pages and seeds

Size: M. Worker: **Sonnet, effort medium** (data migration; `docs_write` failure path). Depends on: Phase 1. Not split.

## Goal

One table says which entity a page describes and one table says what a detected container becomes; publishing a page never creates a fallback Code Module; rows that stored a business rule as a module carry the new kind. Proven by the SDK and API tests and the migration test below.

## Confirm first (orchestrator, before launch)

- Read `seedStructuralMap` in `apps/api/src/modules/software/software.seed.ts` (lines 81–309) in full. State here how a root is parented under the application anchor and whether a root's path may equal the anchor's.
- The latest migration folder name; give this brief the exact timestamp for its migration.
- How `apps/api/src/http/errors.ts` registers an error (shape of one entry).
- A read-only count of rows the migration will change: `SELECT count(*) FROM projects_software_entities WHERE kind = 'module' AND profile = 'business-rule'`. Record the number.

## Context

- `apps/api/src/modules/docs/docs.unit-entity.ts`: `entityShapeForUnit(kind)` (line 12) returns `{ kind, profile }`, defaulting to `module`; `resolveUnitEntity` (line 55) returns the owning entity or creates one with that shape, parented to the container's entity when one exists.
- `apps/api/src/modules/docs/docs.init.ts`: `ENTITY_MAPPING` (line 20), keyed by `DocsProjectType`.
- `apps/api/src/modules/software/software.seed.ts`: `ROOT_DEFAULTS` (line 31), keyed by `app`, `package`, `service`, `api`, `sdk`.
- `plans/software-definitions-and-planning-defaults/guidance/definitions.md` §6 and §7; `guidance/docs.md` §3 (the error `projects/docs-unit-owner-not-found` only).

## Decisions that apply

- **D04**: "Every other page kind attaches to the entity that owns its source paths or, failing that, to the entity of its container. It never creates an entity… `docs_write` fails with `projects/docs-unit-owner-not-found`."
- **D05**: "One exported table, `SOFTWARE_CONTAINER_SHAPE`… `software_structural_seed` maps its five root kinds onto it: `app` → `web-app`, `service` and `api` → `service-api`, `package` and `sdk` → `library-sdk`."
- **D02**: "Existing rows with kind `module` and profile `business-rule` are changed to kind `business-rule` by a data migration."

## Contracts

```ts
// sdk/src/docs-templates.ts
export const DOCS_UNIT_ENTITY_SHAPE: Record<DocsUnitKind,
  | { creates: { kind: SoftwareEntityKind; profile: SoftwareProfile }; onlyIn?: readonly DocsProjectType[] }
  | { attachesTo: 'owner' | 'sdk-resource' }>
export const SOFTWARE_CONTAINER_SHAPE: Record<DocsProjectType,
  { kind: SoftwareEntityKind; profile: SoftwareProfile } | { skip: string }>
```

`DOCS_UNIT_ENTITY_SHAPE` is `guidance/definitions.md` §6, row by row. `SOFTWARE_CONTAINER_SHAPE` is `ENTITY_MAPPING` as it is today, moved.

## Steps

1. Add both tables to `sdk/src/docs-templates.ts`. Move the content of `ENTITY_MAPPING` into `SOFTWARE_CONTAINER_SHAPE` and make `docs.init.ts` import it; delete `ENTITY_MAPPING`.
2. `entityShapeForUnit` reads `DOCS_UNIT_ENTITY_SHAPE` and returns the `creates` shape, or `null` for an attaching kind. Remove the `switch` and its default.
3. `resolveUnitEntity`: when an owner exists, return it, as today. When none exists and the kind creates an entity (and `onlyIn`, if set, includes the container's type), create it as today. When the kind attaches: `sdk-resource` attachment returns the entity of the unit's `sdk-resource` page (the unit key up to the last dot); `owner` attachment returns the container's entity. When neither exists, return the error `projects/docs-unit-owner-not-found`; the caller (`writeUnits`) reports it for that unit and continues with the others.
4. Register the error in `errors.ts` with the code, status and message of `guidance/docs.md` §3.
5. `software.seed.ts`: replace `ROOT_DEFAULTS` with a mapping from root kind to `DocsProjectType` (`app` → `web-app`, `service` → `service-api`, `api` → `service-api`, `package` → `library-sdk`, `sdk` → `library-sdk`) and read the shape from `SOFTWARE_CONTAINER_SHAPE`. A root of kind `app` whose path equals the application anchor's path is the anchor: create no second entity for it. A root whose shape is a skip is reported as skipped, not created.
6. Migration, in a new folder with the timestamp given, containing exactly:

```sql
UPDATE projects_software_entities
SET kind = 'business-rule'
WHERE kind = 'module' AND profile = 'business-rule';
```

## Tests

- SDK: `DOCS_UNIT_ENTITY_SHAPE` has a key for every `DOCS_UNIT_KINDS` value; `job` creates `worker`; `config` attaches to the owner; `SOFTWARE_CONTAINER_SHAPE` has a key for every `DOCS_PROJECT_TYPES` value.
- API: a `config` unit with no owner and no container entity fails with the new error and other units in the same call are written; a `job` unit with no owner creates a `worker` entity; an `sdk-method` unit attaches to its resource's entity; a `business-rule` unit creates a `business-rule` entity.
- API: `docs_init` and `software_structural_seed` give the same kind and profile for a package and for a service; an `app` root at the anchor path creates one entity.
- Migration, loopback database: a row with kind `module` and profile `business-rule` becomes `business-rule`; a row with kind `module` and profile `generic` is unchanged; running the SQL twice changes nothing more.

## Verification

```bash
pnpm --filter @876/projects exec vitest run src/docs-templates.test.ts
pnpm --filter @876/projects-api exec vitest run src/modules/docs src/modules/software
pnpm test:api:delivery-db
grep -rn "ENTITY_MAPPING\|ROOT_DEFAULTS" apps/api/src sdk/src
```

The last command prints nothing. Do not apply the migration to any database but the loopback test database.

## Report

`plans/software-definitions-and-planning-defaults/reports/02-one-mapping-for-pages-and-seeds-report.md`. Include the migration SQL in full.
