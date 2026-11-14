---
size: medium
parent: 09-views
dependsOn:
  - 08c-coverage-view
scopePaths:
  - apps/api/src/modules/software/software.system-map.ts
  - apps/api/src/modules/software/software.repository.ts
  - apps/api/src/modules/software/index.ts
  - apps/api/src/modules/software/__tests__
  - apps/api/src/modules/docs/docs.routes.ts
  - apps/api/src/modules/docs/docs.controller.ts
  - sdk/src/types/software.ts
  - sdk/src/resources/software.ts
  - src/features/docs
  - src/app/(app)
forbiddenPaths:
  - apps/api/prisma
---

# Phase 9a: System map

Size: M. Worker: **Sonnet, effort medium**. Parent: `09-views.md`. Depends on: 08c accepted; definitions plan Phase 4 merged.

## Goal

One page shows every Application of the organization that the reader may see, with its Services and Packages, what each is for, how well it is documented, and what depends on what, across Projects. Proven by the API and web tests below.

## Confirm first (orchestrator, before launch)

- How the API decides which Projects a caller can read (the function the Projects list route uses). Name it here; this brief calls it and adds no second authorization rule.
- What the definitions plan's Phase 4 report says about cross-Project relations: how `relate` stores them and how a reader without access sees one (`In another project`).
- The organization-level Docs route is `src/app/(app)/docs/page.tsx` (Phase 16b, the Docs hub). The System map is a section at its top; confirm the hub's structure and read the matching guide in `node_modules/next/dist/docs/` before changing it.
- Whether the reader can already draw a diagram from data (`docs-exhibit.tsx`, exhibit type `diagram.flow`). If it can, the map's diagram uses it.

## Context

- `SoftwareEntity` has `projectId`, `kind`, `name`, `summary`, `docDepth`, `parentEntityId`. `SoftwareEntityRelation` has `fromEntityId`, `toEntityId`, `type`, `note`.
- An Application's plain-words text is the `purpose` field of its `overview` page (Phase 2).
- Labels: `plans/progressive-documentation-standard/guidance/agent-text.md` §6: `System map`, `In another project`, `Not documented yet`.

## Contracts

```ts
// sdk/src/types/software.ts
export const systemMapSchema = z.object({
  object: z.literal('projects.system-map'),
  applications: z.array(z.object({
    entityId: z.string(), projectId: z.string(), projectKey: z.string(), projectName: z.string(),
    key: z.string(), name: z.string(), purpose: z.string().nullable(),
    docDepth: softwareDocDepthSchema,
    parts: z.array(z.object({
      entityId: z.string(), kind: z.enum(['service', 'package', 'worker']),
      key: z.string(), name: z.string(), summary: z.string().nullable(),
    })),
  })),
  relations: z.array(z.object({
    fromEntityId: z.string(), toEntityId: z.string().nullable(),   // null when the reader cannot see the target
    type: softwareRelationTypeSchema, crossProject: z.boolean(),
  })),
  endToEndWorkflows: z.array(z.object({
    entityId: z.string(), projectKey: z.string(), name: z.string(), applications: z.array(z.string()),
  })),
  truncated: z.boolean(),
})
```

API: `GET /docs/system-map` at organization level. SDK: `software.systemMap(organizationId)`.

Limits: 200 applications, 50 parts per application, 2000 relations; `truncated` is true when any limit is hit.

## Steps

1. `software.system-map.ts`: load the Projects the caller can read; load their entities of kind `application`, and for each its descendants of kind `service`, `package` and `worker`; load relations whose `from` entity is one of those. A relation whose `to` entity is in a Project the caller cannot read is returned with `toEntityId: null`. Entities of unreadable Projects never appear, by name or by id.
2. `purpose`: the `purpose` field of the Application's `overview` unit page when the page is neither a stub nor stale; otherwise `null`.
3. `endToEndWorkflows`: entities of kind `workflow` in readable Projects whose `workflow` page has `participants` with entity keys that belong to more than one Application.
4. Route, controller and SDK method.
5. Page `System map`: a list of Applications grouped by Project, each showing its name, its purpose (or `Not documented yet`), its documentation depth and its parts; a table "What depends on what" with one row per relation (from, relation type with its definition as tooltip, to, or `In another project`); the diagram when the reader can draw one; the list of end-to-end workflows.
6. Render the System map at the top of the Docs hub (`src/app/(app)/docs/page.tsx`, Phase 16b), above the Project blocks, per D12 as amended and D27. It is not a separate page or sidebar entry.

## Tests

- API: a caller with access to Projects A and B gets both Applications and the relation between them; a caller with access to A only gets A's Application, and the relation with `toEntityId: null`; the response contains no name, key or id of anything in B (assert on the serialized response).
- API: an Application whose overview is a stub has `purpose: null`.
- Web: the page renders two Applications and one relation row; a relation with a null target renders `In another project`.

## Verification

```bash
pnpm --filter @876/projects-api exec vitest run src/modules/software
pnpm --filter @876/projects exec vitest run src/types src/resources/software.test.ts
pnpm exec vitest run src/features/docs
```

## Report

`plans/progressive-documentation-standard/reports/09a-system-map-report.md`.
