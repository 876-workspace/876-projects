# Phase 6b: Schema Generator — Implementation Report

**Brief:** `plans/progressive-documentation-standard/briefs/06b-schema-generator.md`
**Branch:** `feature/progressive-documentation-standard`
**Date:** 2026-11-14

## Confirm First Findings

### 1. `data-model` template field names and types in `sdk/src/docs-templates.ts` (lines 535–567)

In `DOCS_TEMPLATES['data-model']` (`source: 'Prisma / SQL'`, `mode: 'reference'`, `sections: ['Fields', 'Relations', 'Indexes', 'Constraints']`):

| Field name | Type | Level | Section | Description |
| --- | --- | --- | --- | --- |
| `name` | `'string'` | `'standard'` | `'Fields'` | The model's name as it appears in its schema or storage definition. |
| `fields` | `'{name,type,required,default}[]'` | `'standard'` | `'Fields'` | Every stored field, its type, whether it is needed and its default value. |
| `relations` | `'object[]'` | `'standard'` | `'Relations'` | Each link to another model, including the linking fields and whether it connects one or many records. |
| `indexes` | `'string[]'` | `'standard'` | `'Indexes'` | Each index, the fields it covers and whether it enforces uniqueness. |
| `constraints` | `'string[]'` | `'standard'` | `'Constraints'` | The checks that limit valid records, including uniqueness, allowed values and deletion rules. |

Generator-owned keys on a `data-model` unit page (`SCHEMA_GENERATOR_KEYS`): `['name', 'table', 'fields', 'relations', 'indexes', 'constraints']`. All other keys in `fields` JSON (such as `description`, `purpose`, `owner`, `invariants`, `lifecycle`, `example`) and all authored prose sections (`section-1`..`section-4`) are agent-owned and preserved across refreshes.

### 2. Phase 6a (`06a-typedoc-generator-report.md`) write path and owner lookup

- **Write path:** `collectReference` (`apps/api/src/modules/docs/docs.collectors.ts`) validates the snapshot, persists it via `repository.storeSnapshot`, acquires the catalog refresh lock via `repository.withCatalogRefresh`, re-verifies the canonical snapshot via `repository.snapshotForRefresh`, and delegates to the generator refresh routine in `apps/api/src/modules/docs/docs.generators.ts` (`refreshGeneratedTypedoc` for `typedoc`, now mirrored by `refreshGeneratedSchema` for `schema`).
- **Per-unit preparation and hybrid merge:** `prepareTypedocReferences` / `ensureTypedocReference` in `apps/api/src/modules/docs/docs.collectors.repository.ts` resolve container paths (`unitContainerPath(path, profile)`), build deterministic `unitKey` values (`docsUnitKey(kind, container, name)`), parse existing `fields.bodyMarkdown` JSON, overwrite only generator-owned keys while preserving agent-owned keys, create `fields` as `owner: 'hybrid'` and prose sections (`section-1`..`section-N`) as `owner: 'authored'`, and publish revisions through `repository.refreshSection` when `sourceFingerprint`, `generatorVersion`, or `reconcileRevision` changes.
- **Owner lookup & `data-model` entity creation:** `ownerEntitiesForPaths(tx, tenantId, projectId, paths)` (`apps/api/src/modules/docs/docs.requirements.repository.ts`) matches paths and ancestor prefixes against active `SoftwareBinding` locators. For `schema`, when a model has no dedicated sub-path owner distinct from its container (`sourceOwner && sourceOwner.entityId !== containerOwner?.entityId`), `ensureSchemaReference` upserts a `data-model` `SoftwareEntity` (`kind: 'data-model'`, `profile: 'data-model'`) parented under the container's entity (`parentEntityId: containerEntityId`), per D04 (`plans/software-definitions-and-planning-defaults/decisions/D04-page-kinds-map-to-entity-kinds.md`). On subsequent refreshes, `prepareSchemaReferences` reuses `page.entityId` so unchanged snapshots skip all writes.

---

## Summary of Changes

1. **SDK Contract (`sdk/src/types/docs-collectors.ts`, `sdk/src/types/docs-collectors.test.ts`)**
   - Added `schemaSnapshotSchema` and `SchemaSnapshot` with `dialect: 'prisma'`, `models` (max 500), `fields` (max 300 per model), `relations` (max 200), and `indexes` (max 200).
   - Extended `docsCollectorSnapshotSchema` discriminated union with `collectorKey: z.literal('schema')`.
   - Added contract unit tests in `sdk/src/types/docs-collectors.test.ts` verifying valid payloads and the 500-model and 300-field bounds.

2. **MCP Schema Collector & Tool Registration (`mcp/src/docs-collectors.ts`, `mcp/src/docs-tool-text.ts`, `mcp/src/docs-collector-tools.ts`, `mcp/src/docs-collectors.test.ts`)**
   - Implemented `collectSchema(text: string): SchemaSnapshot` in `mcp/src/docs-collectors.ts` as a line-based Prisma parser:
     - Strips `//` comments outside string literals and skips `enum`, `datasource`, `generator`, `type`, and `view` blocks.
     - Collects all `model` names in the file so relation fields are identified whether they reference another model in the same file (e.g. `links SoftwareEntityLink[]`) or carry `@relation(...)` (e.g. `project Project @relation(fields: [projectId], references: [id], onDelete: Cascade)`).
     - Extracts `@default(...)` with balanced-parenthesis handling (e.g. `@default(cuid())`, `@default([])`, `@default("active")`), field-level `@id` and `@unique` indexes, block-level `@@index`, `@@unique`, and `@@id` indexes, and `@@map("...")` table names.
   - Registered `{ key: 'schema', version: '1', collect: (text) => collectSchema(text) }` in `DEFAULT_DOCS_COLLECTORS`.
   - Added `DOCS_TOOL_TEXT.docsCollectReference.schema` in `mcp/src/docs-tool-text.ts` with the exact wording from `guidance/agent-text.md` §3 and added `'schema'` to the `docs_collect_reference` `collector` enum and description in `mcp/src/docs-collector-tools.ts`.
   - Added unit and real-input tests in `mcp/src/docs-collectors.test.ts`:
     - Tested `collectSchema` on a trimmed fixture cut from `apps/api/prisma/schema/software.prisma` (`SoftwareEntity`, `SoftwareEntityRelation`, `SoftwareEntityLink`).
     - Tested `collectDocsSnapshot({ key: 'schema', ... })` end-to-end on the real `apps/api/prisma/schema/software.prisma` and `apps/api/prisma/schema/docs.prisma` files, and ran `collectSchema` across all 48 real `.prisma` files in `apps/api/prisma/schema/`.

3. **API Reference Collection & Generation (`apps/api/src/modules/docs/docs.collectors.ts`, `apps/api/src/modules/docs/docs.collectors.repository.ts`, `apps/api/src/modules/docs/docs.generators.ts`, `apps/api/src/modules/docs/__tests__/docs.collectors.test.ts`)**
   - Added the `collectorKey === 'schema'` branch in `collectReference` (`docs.collectors.ts`), delegating under `withCatalogRefresh(..., 'schema', ...)` to `refreshGeneratedSchema`.
   - Implemented `prepareSchemaReferences` and `ensureSchemaReference` in `docs.collectors.repository.ts` and `refreshGeneratedSchema` in `docs.generators.ts`.
   - Added server unit tests in `apps/api/src/modules/docs/__tests__/docs.collectors.test.ts` verifying:
     - Creation of `data-model` pages (`data-model:apps/api/SoftwareEntity`) and `data-model` entities under the container's entity (`parentEntityId: 'api-owner'`) with generator-owned fields populated.
     - Preservation of agent-written invariants (`invariants`, `description`, `owner`, `lifecycle`) and authored prose (`Constraints` section) across a schema refresh when model fields change.
     - Idempotency (`refreshed: false, pagesCreated: 0`, zero database writes) when collecting the same schema snapshot twice.

---

## Verification Commands & Observed Results

### 1. SDK Contract Unit Tests
Command:
```bash
pnpm --filter @876/projects exec vitest run src/types
```
Result:
```text
 RUN  v4.1.11 /root/projects/876-projects/sdk

 Test Files  8 passed (8)
      Tests  107 passed (107)
   Start at  20:45:36
   Duration  2.06s (transform 1.54s, setup 0ms, import 3.70s, tests 355ms, environment 1ms)
```

### 2. MCP Collector Unit & Real-Schema Tests
Command:
```bash
pnpm --filter @876/projects-mcp exec vitest run src/docs-collectors.test.ts
```
Result:
```text
 RUN  v4.1.11 /root/projects/876-projects/mcp

 Test Files  1 passed (1)
      Tests  17 passed (17)
   Start at  20:44:46
   Duration  2.80s (transform 1.16s, setup 0ms, import 2.24s, tests 381ms, environment 0ms)
```

### 3. API Docs Collectors & Generators Unit Tests
Command:
```bash
pnpm --filter @876/projects-api exec vitest run --maxWorkers=2 src/modules/docs/__tests__/docs.collectors.test.ts src/modules/docs/__tests__/docs.generators.test.ts src/modules/docs/__tests__/docs.catalog.test.ts src/modules/docs/__tests__/docs.unit-entity.test.ts
```
Result:
```text
 RUN  v4.1.11 /root/projects/876-projects/apps/api

 Test Files  4 passed (4)
      Tests  80 passed (80)
   Start at  20:45:40
   Duration  5.30s (transform 4.30s, setup 772ms, import 6.60s, tests 2.34s, environment 1ms)
```

*(Note: Per host constraints, `tsc --noEmit` was omitted to avoid host OOM, and DB integration tests were omitted because Docker is unavailable in this environment.)*
