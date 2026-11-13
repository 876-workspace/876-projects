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

Size: M. Worker: **Sonnet, effort medium** (authorization). Depends on: Phase 1. Not split.

## Goal

A Software Entity can be related to an entity in another Project of the same organization; the caller must be able to read that Project; and a reader who cannot read it sees that a relation exists and nothing about its target. Proven by the API tests below, including a reader with access to one Project only.

## Confirm first (orchestrator, before launch)

- The function that decides whether a caller can read a Project (the one Project read routes use). Name it and its inputs here. This brief calls it and writes no authorization rule of its own.
- How `relate` and the entity detail read receive the caller's identity (`organizationId` only today, or an identity object). If the identity is not available in `software.service.ts`, name the layer that has it and pass it down.
- The shape the entity detail returns for relations (`software.service.ts` lines 568–602: `relations` with `fromEntityId`, `toEntityId`, `type`, `note` and the other entity).

## Context

- `relate(organizationId, projectRef, entityRef, input)` in `apps/api/src/modules/software/software.service.ts` (line 786) loads both entities with `repository.getById(tenantId, projectId, …)`, so both must be in one Project today.
- `softwareRelationInputSchema` in `sdk/src/types/software.ts`: `{ toEntityId, type, note? }`.
- `SoftwareEntityRelation` has `tenantId`, `fromEntityId`, `toEntityId`, `type`, `note`. No schema change is needed.
- `plans/software-definitions-and-planning-defaults/guidance/docs.md` §3 (the error `projects/software-relation-forbidden`), §5 (the `toProject` parameter) and §6 (the label `In another project`).

## Decisions that apply

- **D07**: "A relation may point to an entity in another Project of the same tenant… The caller must be able to read that Project; otherwise the call fails with `projects/software-relation-forbidden`… A reader who cannot read the other Project sees the relation type and 'In another project', not the entity's name or summary… Decisions, links and source bindings stay inside their Project."

## Contracts

```ts
softwareRelationInputSchema: { toEntityId: string; type; note?; toProject?: string }   // Project ID or key
```

A relation in an entity's detail gains:

```ts
otherProject: { id: string; key: string; name: string } | null   // null when the same Project
redacted: boolean          // true when the caller cannot read the other Project
```

When `redacted` is true, the other entity's `id`, `key`, `name`, `kind` and `summary` are absent from the response; `type` and `redacted` remain.

## Steps

1. Add `toProject` to the input schema with the description from `guidance/docs.md` §5.
2. `relate`: when `toProject` is given, resolve it in the same tenant, check the caller can read it with the function named under "Confirm first", and load the target entity from it. A missing Project or entity gives the existing not-found error. A Project the caller cannot read gives `projects/software-relation-forbidden`; register that error from `guidance/docs.md` §3. Without `toProject`, behaviour is unchanged.
3. Removing a relation works for a cross-Project relation from the Project of its `from` entity.
4. Entity detail: for each relation whose other entity is in another Project, set `otherProject` when the caller can read that Project, otherwise set `redacted` and drop the other entity's fields. Incoming relations from other Projects follow the same rule.
5. `software_entity_upsert` in `mcp/src/software-tools.ts`: accept `toProject` on a relation input, with the parameter description from the guidance. In the text result, a redacted relation prints its type and `In another project`.
6. Web: where an entity's relations are listed (`src/features/software` or the docs maintain page), show the other Project's key beside a cross-Project relation, and `In another project` for a redacted one.
7. Deleting an entity still removes its relations in both directions (the foreign keys cascade); add a test, not code.

## Tests

- Caller with read access to Projects A and B relates an entity in A to one in B: the relation is stored; A's entity detail shows it with `otherProject` set.
- Caller with access to A only: creating it fails with 403 and the new code; nothing is stored.
- Reader with access to A only reads A's entity: the relation has `redacted: true`; the serialized response contains no id, key, name or summary of B's entity or Project (assert on the JSON string).
- Reader with access to B only reads B's entity: the incoming relation is redacted the same way.
- Same-Project relations are unchanged: the existing tests pass without edits.
- A `toProject` in another tenant gives not-found.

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
