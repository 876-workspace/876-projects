---
size: medium
parent: 06-generators
dependsOn:
  - 06a-typedoc-generator
scopePaths:
  - sdk/src/types/docs-collectors.ts
  - mcp/src/docs-collectors.ts
  - mcp/src/docs-collectors.test.ts
  - mcp/src/docs-tool-text.ts
  - apps/api/src/modules/docs/docs.collectors.ts
  - apps/api/src/modules/docs/__tests__
forbiddenPaths:
  - apps/api/prisma
---

# Phase 6b: Schema generator

Size: M. Worker: Gemini Flash High. Parent: `06-generators.md`. Depends on: 06a accepted.

## Goal

`docs_collect_reference` accepts a Prisma schema file and creates or refreshes one `data-model` page per model, with fields, relations and indexes filled. Proven by the tests below, using a fixture cut from `apps/api/prisma/schema/software.prisma`.

## Confirm first (orchestrator, before launch)

- The `data-model` template's field names in `sdk/src/docs-templates.ts` after Phase 2 (sections today: Fields, Relations, Indexes, Constraints). List them here with their types.
- What 06a's report says about the write path and the owner lookup; this brief uses the same functions.

## Context

- `mcp/src/docs-collectors.ts`: `collectTypedoc` (06a) and `collectOpenApi` are the models. The collector receives the file text; it never executes code.
- `sdk/src/types/docs-collectors.ts`: the snapshot union, with the `typedoc` branch from 06a.
- Prisma schema syntax: `model Name { field Type? @attr … @@index([…]) @@unique([…]) @@map("…") }`. A multi-file schema is collected one file at a time.

## Decisions that apply

- **D09**: the server never reads a repository; the MCP client parses the file. Generator-owned fields are overwritten on refresh; agent-owned fields survive.
- **D23**: this is the first schema generator; SQL and other formats are follow-up Issues.

## Contracts

Snapshot payload for `collectorKey: 'schema'`:

```ts
{
  dialect: 'prisma'
  models: Array<{
    name: string
    table: string | null                       // from @@map
    fields: Array<{ name: string; type: string; nullable: boolean; list: boolean; default: string | null; attributes: string[] }>
    relations: Array<{ field: string; target: string; onDelete: string | null }>
    indexes: Array<{ kind: 'index' | 'unique' | 'id'; fields: string[] }>
  }>
}
```

Limits: 500 models, 300 fields per model.

Generator-owned on a `data-model` page: the fields that hold the model's fields, relations, indexes and constraints (names under "Confirm first"). Agent-owned: what the model represents, its owner, its invariants and its lifecycle.

Unit key: `data-model:<container>/<Model>`.

## Steps

1. Add the `schema` branch to `docsCollectorSnapshotSchema`.
2. `collectSchema(text)` in `mcp/src/docs-collectors.ts`: a line-based parser for `model` blocks. A field line is `name Type[?|[]] attributes…`; a relation is a field whose type is another model in the same file or that carries `@relation`; `@default(…)` gives the default; lines starting with `@@index`, `@@unique` and `@@id`, and field-level `@id` and `@unique`, give indexes; `@@map("x")` gives the table. Comments (`//`) are ignored. `enum`, `datasource` and `generator` blocks are skipped. Add it to `DEFAULT_DOCS_COLLECTORS`.
3. Server: handle `schema` in `collectReference` through the same write path as 06a: upsert one `data-model` unit per model, set only generator-owned fields. A model with no owning entity creates a `data-model` entity under the container's entity (definitions plan D04 allows `data-model` pages to create one).
4. Add the `schema` description from `guidance/agent-text.md` §3 to the generator parameter text in `mcp/src/docs-tool-text.ts`.

## Tests

- Collector: the fixture gives `SoftwareEntity` with its `@@unique([tenantId, projectId, key])` as a unique index, `parentEntityId` as nullable, the `project` relation with `onDelete: Cascade`, and table `projects_software_entities`.
- Server: pages are created; an agent-written invariant survives a refresh; collecting twice writes nothing.

## Verification

```bash
pnpm --filter @876/projects-mcp exec vitest run src/docs-collectors.test.ts
pnpm --filter @876/projects-api exec vitest run src/modules/docs
cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit
```

## Report

`plans/progressive-documentation-standard/reports/06b-schema-generator-report.md`.
