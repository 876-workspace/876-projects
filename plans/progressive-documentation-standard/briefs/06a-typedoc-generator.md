---
size: medium
parent: 06-generators
dependsOn:
  - 02-templates-and-page-kinds
scopePaths:
  - sdk/src/types/docs-collectors.ts
  - sdk/src/doc-generator-contracts.ts
  - mcp/src/docs-collectors.ts
  - mcp/src/docs-collectors.test.ts
  - mcp/src/docs-collector-tools.ts
  - mcp/src/docs-tool-text.ts
  - apps/api/src/modules/docs/docs.collectors.ts
  - apps/api/src/modules/docs/docs.collectors.repository.ts
  - apps/api/src/modules/docs/docs.generators.ts
  - apps/api/src/modules/docs/__tests__
forbiddenPaths:
  - apps/api/prisma
---

# Phase 6a: TypeDoc generator

Size: M. Worker: Gemini Flash High. Parent: `06-generators.md`. Depends on: Phase 2.

## Goal

`docs_collect_reference` accepts the JSON TypeDoc prints for a package and creates or refreshes one `sdk-resource` page per resource and one `sdk-method` page per method, with the generated fields filled. Proven by the tests below, using a fixture generated from this repository's own SDK.

## Confirm first (orchestrator, before launch)

- Read `apps/api/src/modules/docs/docs.collectors.ts` (`collectReference`, line 47) and `docs.generators.ts` (`refreshGeneratedSections`, line 29) in full. State here: how an OpenAPI snapshot becomes pages, how generated sections are marked as generator-owned, and which function a new collector key must be added to.
- The TypeDoc major version to accept, and how the fixture is produced. `typedoc` is not a dependency of this repository: generate the fixture once on another machine or with `pnpm dlx typedoc --json` and commit only the trimmed JSON fixture. Do not add a dependency.
- Whether `DocsCollectorSnapshot.collectorKey` values must also appear in `DOC_GENERATOR_NAMES` (`sdk/src/doc-generator-contracts.ts`); `typedoc` is already listed there.

## Context

- `sdk/src/types/docs-collectors.ts`: `docsCollectorSnapshotSchema` is a discriminated union on `collectorKey` with two branches, `876-error-registry` and `openapi`; `DocsCollector` is `{ key, version, collect(text, context) }`; `MAX_DOCS_SNAPSHOT_BYTES` is 3 MB.
- `mcp/src/docs-collectors.ts`: `collectOpenApi` (line 239) is the model for a collector; `DEFAULT_DOCS_COLLECTORS` (line 316) lists them; `collectDocsSnapshot` (line 330) reads the file and builds the snapshot.
- The `sdk-resource` and `sdk-method` templates in `sdk/src/docs-templates.ts`.
- `plans/progressive-documentation-standard/guidance/agent-text.md` §3 (generator descriptions).

## Contracts

Snapshot payload for `collectorKey: 'typedoc'`:

```ts
{
  package: { name: string; version: string | null }
  resources: Array<{
    name: string                      // as consumers name it, e.g. "customers"
    importPath: string
    object: Array<{ name: string; type: string; required: boolean; nullable: boolean; description: string }>
    methods: Array<{
      name: string                    // e.g. "customers.create"
      signature: string
      parameters: Array<{ name: string; type: string; required: boolean; default: string | null; description: string }>
      returns: { type: string; description: string }
      source: string                  // repository-relative path
    }>
  }>
}
```

Limits: 200 resources, 100 methods per resource, 200 attributes and 100 parameters each.

Generator-owned fields: on `sdk-resource`: `name`, `package`, `object`, `methods`; on `sdk-method`: `resource`, `signature`, `parameters`, `returns`. Agent-owned: `description`, `events`, `errors`, `examples`, `since`, and every prose section.

Unit keys: `sdk-resource:<container>/<resource>` and `sdk-method:<container>/<resource>.<method>`.

## Steps

1. **Schema.** Add the `typedoc` branch to `docsCollectorSnapshotSchema` with the payload above.
2. **Client collector.** In `mcp/src/docs-collectors.ts`, add `collectTypedoc(text)`: parse TypeDoc JSON; reject any other major version than the one named under "Confirm first" with the error `Unsupported TypeDoc version {found}; expected {major}.x`. A resource is an exported class or interface whose public members include at least one method, or an exported object of functions; its attributes come from the type the resource's methods return most often, falling back to the class's own properties. Nested parameter fields are flattened as `parent.child`. Add it to `DEFAULT_DOCS_COLLECTORS`.
3. **Server.** In `collectReference`, handle `typedoc`: for each resource, upsert the `sdk-resource` unit and one `sdk-method` unit per method through the same write path the OpenAPI branch uses, setting only generator-owned fields and leaving agent-owned fields as they are on an existing page. A new page is created with status `draft` and agent-owned fields absent. Pages attach to the Package entity that owns `source`; with no owner, fail with `projects/docs-unit-owner-not-found`.
4. **Version.** Set `attributes.version` on the owning Package entity to `package.version` when it is not null.
5. **Idempotence.** A snapshot whose fingerprint equals the stored one writes nothing and reports `refreshed: false`, as the existing branches do.
6. **Tool text.** Add the `typedoc` description to the generator parameter in `mcp/src/docs-tool-text.ts`.

## Tests

- Collector: the fixture yields the expected resources and methods; a method's nested parameter is flattened; an unsupported version is rejected with the message above.
- Server: collecting the fixture creates the pages with generator-owned fields filled; writing `description` and `examples` on one page with `docs_write` and collecting again keeps them and refreshes `signature`; collecting the same snapshot twice writes nothing.
- A snapshot over the limits is rejected by the schema.

## Verification

```bash
pnpm --filter @876/projects exec vitest run src/types
pnpm --filter @876/projects-mcp exec vitest run src/docs-collectors.test.ts
pnpm --filter @876/projects-api exec vitest run src/modules/docs
cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit
```

## Report

`plans/progressive-documentation-standard/reports/06a-typedoc-generator-report.md`.
