---
size: medium
dependsOn:
  - 01-vocabulary-and-kinds
scopePaths:
  - sdk/src/types/software.ts
  - sdk/src/resources/software.ts
  - sdk/src/resources/software.test.ts
  - apps/api/src/modules/software/software.service.ts
  - apps/api/src/modules/software/software.repository.ts
  - apps/api/src/modules/software/software.schemas.ts
  - apps/api/src/modules/software/__tests__
  - apps/api/src/http/errors.ts
  - mcp/src/software-tools.ts
  - src/features/software
  - src/features/docs
forbiddenPaths:
  - apps/api/prisma
---

# Phase 4: Relations across Projects

Size: M. Worker: Codex terra, high. Depends on: Phase 1. Not split.

## Goal

A Software Entity can be related to an entity in another Project of the same organization, and its detail shows the other Project's key and name. A `toProject` in another organization is not found. Proven by the API tests below.

## Confirm first (orchestrator, before launch)

Resolved 2026-11-13: the Projects API has no per-Project read rule, so "can read the Project" means "the Project is in the caller's organization" (D07 amendment). This brief writes no authorization rule and no redaction. `resolveProject(organizationId, projectRef)` in `software.service.ts` already scopes a Project to its organization; use it for `toProject`.

## Context

- `relate(organizationId, projectRef, entityRef, input)` in `apps/api/src/modules/software/software.service.ts` (line 786) loads both entities with `repository.getById(tenantId, projectId, …)`, so both must be in one Project today.
- `softwareRelationInputSchema` in `sdk/src/types/software.ts`: `{ toEntityId, type, note? }`.
- `SoftwareEntityRelation` has `tenantId`, `fromEntityId`, `toEntityId`, `type`, `note`. No schema change is needed.
- `plans/software-definitions-and-planning-defaults/guidance/docs.md` §3 (§5: the `toProject` parameter).

## Decisions that apply

- **D07** (amended 2026-11-13): "A relation may point to an entity in another Project of the same tenant… The target Project must be in the same organization… Decisions, links and source bindings stay inside their Project."

## Contracts

```ts
softwareRelationInputSchema: { toEntityId: string; type; note?; toProject?: string }   // Project ID or key
```

A relation in an entity's detail gains:

```ts
otherProject: { id: string; key: string; name: string } | null   // null when the same Project
```


## Steps

1. Add `toProject` to the input schema with the description from `guidance/docs.md` §5.
2. `relate`: when `toProject` is given, resolve it with `resolveProject(organizationId, toProject)` (same organization) and load the target entity from it. A missing Project, a Project in another organization or a missing entity gives the existing not-found error. Without `toProject`, behaviour is unchanged.
3. Removing a relation works for a cross-Project relation from the Project of its `from` entity.
4. Entity detail: for each relation whose other entity is in another Project, set `otherProject` (id, key, name). Incoming relations from other Projects follow the same rule.
5. `software_entity_upsert` in `mcp/src/software-tools.ts`: accept `toProject` on a relation input, with the parameter description from the guidance.
6. Web: where an entity's relations are listed (`src/features/software` or the docs maintain page), show the other Project's key beside a cross-Project relation.
7. Deleting an entity still removes its relations in both directions (the foreign keys cascade); add a test, not code.

## Tests

- Relate an entity in Project A to one in Project B of the same organization: the relation is stored and A's entity detail shows it with `otherProject` set; B's detail shows the incoming relation with `otherProject` set.
- A `toProject` in another organization gives not-found; nothing is stored.
- A missing target entity in B gives not-found.
- Same-Project relations are unchanged: the existing tests pass without edits.
- Deleting an entity removes its relations in both directions.

## Verification

```bash
pnpm --filter @876/projects exec vitest run src/types src/resources/software.test.ts
pnpm --filter @876/projects-api exec vitest run src/modules/software
pnpm --filter @876/projects-mcp exec vitest run src/handlers.scoped-auth.test.ts src/tool-policy.test.ts
pnpm exec vitest run src/features/software
cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit
```

## Report

`plans/software-definitions-and-planning-defaults/reports/04-relations-across-projects-report.md`.
