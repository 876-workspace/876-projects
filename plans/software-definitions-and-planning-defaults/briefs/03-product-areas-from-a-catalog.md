---
size: small
dependsOn:
  - 02-one-mapping-for-pages-and-seeds
scopePaths:
  - sdk/src/types/docs-init.ts
  - apps/api/src/modules/docs/docs.init.ts
  - apps/api/src/modules/docs/docs.init.repository.ts
  - apps/api/src/modules/docs/__tests__/docs.init.test.ts
  - mcp/src/docs-init-tool.ts
  - mcp/src/docs-init-tool.test.ts
  - mcp/src/docs-tool-text.ts
  - sdk/src/guidance/seed.ts
forbiddenPaths:
  - apps/api/prisma
---

# Phase 3: Product Areas from a module catalog

Size: S. Worker: Gemini Flash High. Depends on: Phase 2. Not split.

## Goal

When an application declares its product modules in a catalog, `docs_init` creates one Product Area per module, and creates none twice. Proven by the API and MCP tests below.

## Confirm first (orchestrator, before launch)

- The shape of `names` in `docsInitInputSchema` (`sdk/src/types/docs-init.ts`): today each entry has `container`, `manifest`, `models`, `routes`. Record the exact schema and its limits.
- What `applyPlan` in `apps/api/src/modules/docs/docs.init.repository.ts` accepts for one entity (`InitPlan['entities'][number]`: `container`, `name`, `key`, `kind`, `profile`, `anchor`, `stubs`) and how it sets a parent, attributes and evidence. If it cannot set a parent or attributes, say which fields this brief adds to `InitPlan`.

## Context

- `apps/api/src/modules/docs/docs.init.ts`: `planInit(input)` (line 74) builds one entity per container with an `overview` stub, then detail stubs from `planDetails` (line 155) for models and route groups, capped by `DOCS_INIT_MAX_STUBS`. `entitySlug` (line 52) and the local `slug` make keys.
- `mcp/src/docs-init-tool.ts` registers `docs_init`; its texts are in `mcp/src/docs-tool-text.ts` (`DOCS_TOOL_TEXT.docsInit`).
- `plans/software-definitions-and-planning-defaults/guidance/docs.md` §1.4 and §5 (the `names[].modules` parameter description).

## Decisions that apply

- **D03**: "A product module is a Product Area (kind `area`). Its catalog key is stored in `attributes.moduleKey`, its evidence source is `repository`, and its key is `<application key>-<module key>`… When an application declares a module catalog, its Product Areas are exactly the catalog's modules."

## Contracts

```ts
// one entry of names[] gains
modules?: Array<{ key: string; label: string; description?: string }>   // at most 100
```

`key` matches `/^[a-z0-9][a-z0-9-]{0,62}$/`. For each module of a container whose entity kind is `application`:

- entity kind `area`, profile `product-feature`, key `<application entity key>-<module key>`, name `label`, summary `description` when given, parent the application entity, `attributes: { moduleKey: <key> }`, evidence source `repository`, origin `seed`;
- one stub page of kind `overview` with the unit key `docsUnitKey('overview', container, 'area-' + key)` and the title `label`.

Modules passed for a container that is not an application are reported under `skipped` with the reason `Product modules apply to applications only.`

## Steps

1. Add `modules` to the `names` entry schema with the description from `guidance/docs.md` §5.
2. `planInit`: after the container entities are planned, add the area entities and their stubs for each application container that has `modules`. Area overview stubs count toward the stub cap after every container's own overview and before detail stubs.
3. `applyPlan`: create areas with their parent and attributes. Running again with the same input creates nothing: an existing entity with the same key is reported as existing, as for containers.
4. `docs_init` MCP tool: accept `modules` and pass it through; add the parameter text. Its summary line counts areas among the entities.
5. Guide: in `sdk/src/guidance/seed.ts`, entry `projects/progressive-docs`, append the sentence of `guidance/docs.md` §1.4 to the end of the section `## Starting a project`.

## Tests

- `planInit` with one `web-app` container and two modules plans three entities and three overview stubs; the areas have the application as parent and `attributes.moduleKey`.
- A second `initDocs` with the same input creates no entity and no stub.
- Modules on a `library-sdk` container are skipped with the stated reason.
- A module key with an uppercase letter is rejected by the schema.
- MCP: the tool passes `modules` to the client and the parameter description equals the guidance text.

## Verification

```bash
pnpm --filter @876/projects exec vitest run src/types src/guidance
pnpm --filter @876/projects-api exec vitest run src/modules/docs/__tests__/docs.init.test.ts
pnpm --filter @876/projects-mcp exec vitest run src/docs-init-tool.test.ts
cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit
```

## Report

`plans/software-definitions-and-planning-defaults/reports/03-product-areas-from-a-catalog-report.md`.
