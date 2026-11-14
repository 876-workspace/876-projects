---
size: large
parent: 16-catalog
dependsOn:
  - 15-reader-clean-up
scopePaths:
  - sdk/src/docs-templates.ts
  - sdk/src/types/docs-catalog.ts
  - sdk/src/types/docs.ts
  - sdk/src/resources/docs.ts
  - sdk/src/contracts.ts
  - sdk/package.json
  - sdk/public-exports.json
  - apps/api/src/modules/docs
  - apps/api/src/http/errors.ts
  - apps/api/src/scripts/export-integration-openapi.ts
  - apps/api/openapi/integration.json
  - apps/api/package.json
forbiddenPaths:
  - src
  - mcp
---

# Phase 16a: Catalog read

Size: L. Worker: Gemini Flash High. Parent: `16-catalog.md`. Depends on: Phase 15 accepted.

## Goal

The API answers three questions the reader needs: which products a Project has and which doc sets each has (with counts), what the menu of one doc set is (groups and items in order), and where a given page belongs (product and doc set). The Projects integration OpenAPI document exists as a file the reference collector can read. Proven by the API and SDK tests below.

## Confirm first (orchestrator, before launch)

- The page `unitKind` and `mode` of pages created by the `openapi` and `error-catalog` collectors (`apps/api/src/modules/docs/docs.collectors.ts` around line 223 and the page writer it calls), and the `owner` values of generated sections (`generated-openapi`, `generated-tool-registry`, `hybrid`, `generated-schema`; see `GENERATOR_OWNER` in `sdk/src/doc-generator-contracts.ts`). Write them here. Step 2 places a generated page by its generator, not its kind.
- Where a new page's key is accepted (the `createPage` input of `POST …/docs/pages/patch` in `docs.schemas.ts` line ~27 and the unit page key builder in `docs.units.repository.ts`). Step 6 adds the reserved-word check there.
- The function the existing `GET …/docs/pages` uses to list reader-visible pages (`controller.listNav`), and how the readDocs guard limits pages by visibility. The catalog uses the same listing, not a second visibility rule.
- The Software entity fields available to the API repository: `id`, `key`, `name`, `kind`, `parentEntityId`, `summary`, `lifecycle`. Confirm names.
- `DocsUnitKind` values at launch. If Phase 2 has merged, `quickstart`, `runbook`, `permissions` and `ui-surface` exist and go in the sets D27 names; otherwise leave them out and Phase 2 adds them (its brief says so).

## Context

- `plans/progressive-documentation-standard/decisions/D27-docs-is-a-catalog-like-stripe.md` §Products and §Doc sets; `D28-reference-sets-read-like-stripes-api-reference.md` (menu rules). Read both in full.
- Docs routes are mounted at `/v1/organizations/:organizationId/projects/:projectId/docs` (`apps/api/src/http/routes.ts` line ~274); reads use the `readDocs` guard (`docs.routes.ts`).
- Generated snapshots: `referenceSnapshotSchema` and `openApiSnapshotSchema` (`operations[]` with `operationId`, `method`, `path`, `summary`) in `sdk/src/doc-generator-contracts.ts`.
- The integration OpenAPI document: `buildIntegrationOpenApi()` in `apps/api/src/modules/integration/integration.openapi.ts`.
- Text for the reserved-key error: `guidance/agent-text.md` §3. Doc set labels: §6.1.

## Decisions that apply

- **D27**, **D28** as above. **D32**: pages hidden from readers are those with `unitStatus` `stub`, no published revision, or lifecycle `archived`; the catalog never counts or lists them.

## Contracts

### SDK (`sdk/src/docs-templates.ts`)

```ts
export const DOCS_SET_KEYS = ['overview', 'get-started', 'guides', 'knowledge-base', 'api-reference',
  'sdk-reference', 'cli-reference', 'mcp-tools', 'configuration', 'metrics', 'changelog', 'internals'] as const
export type DocsSetKey = (typeof DOCS_SET_KEYS)[number]
export type DocsSetGrouping = 'none' | 'area' | 'api-resource' | 'sdk-resource' | 'command' | 'tool-group' | 'owner' | 'subsystem'
export type DocsSet = {
  key: DocsSetKey
  label: string                       // from guidance/agent-text.md §6.1
  kinds: readonly DocsUnitKind[]
  generators: readonly DocGeneratorName[]
  grouping: DocsSetGrouping
  reference: boolean                  // api-reference, sdk-reference, cli-reference, mcp-tools
}
export const DOCS_SETS: readonly DocsSet[]  // in D27's order, kinds and generators per D27's table
export function docsSetForPage(page: { unitKind: DocsUnitKind | null; generator: DocGeneratorName | null }): DocsSetKey | null
```

Generators: `openapi`, `error-catalog`, `schema` → `api-reference`; `typedoc` → `sdk-reference`; `cli` → `cli-reference`; `mcp-tool-registry` → `mcp-tools`; `config` → `configuration`; `statistics` → `metrics`; `job-registry`, `storybook` → `internals`. `changelog` has no kinds and no generators (Phase 9b fills it). A test fails when any `DocsUnitKind` or `DocGeneratorName` maps to no set or to two.

### SDK types (`sdk/src/types/docs-catalog.ts`, exported from `@876/projects/contracts`)

```ts
docsCatalogSchema = z.object({
  object: z.literal('projects.docs-catalog'),
  project: z.object({ id: z.string(), key: z.string(), name: z.string(), description: z.string().nullable() }),
  products: z.array(z.object({
    entityId: z.string(), key: z.string(), name: z.string(),
    kind: z.enum(['application', 'service', 'package']),
    summary: z.string().nullable(),
    overviewPageKey: z.string().nullable(),
    sets: z.array(z.object({ key: docsSetKeySchema, label: z.string(), pageCount: z.number().int(), reference: z.boolean() })),
  })),
  projectSets: z.array(z.object({ key: docsSetKeySchema, label: z.string(), pageCount: z.number().int(), reference: z.boolean() })),
  projectOverviewPageKey: z.string().nullable(),
})

docsSetMenuSchema = z.object({
  object: z.literal('projects.docs-set'),
  product: z.object({ entityId: z.string(), key: z.string(), name: z.string() }).nullable(),  // null: the Project's own pages
  set: z.object({ key: docsSetKeySchema, label: z.string(), reference: z.boolean() }),
  groups: z.array(z.object({
    key: z.string(), title: z.string(),
    items: z.array(z.object({
      pageId: z.string(), pageKey: z.string(), title: z.string(), summary: z.string().nullable(),
      anchor: z.string().nullable(),           // generated operation id, error code or tool name
      operation: z.enum(['object', 'create', 'retrieve', 'update', 'list', 'delete']).nullable(),
      method: z.string().nullable(),           // HTTP method for API reference items
      depth: z.number().int(),                 // 0 for top level; hand-written child pages indent by their parentPageId depth
    })),
  })),
})

docsPagePlacementSchema = z.object({
  product: z.object({ entityId: z.string(), key: z.string(), name: z.string() }).nullable(),  // null: the Project's own pages
  set: z.object({ key: docsSetKeySchema, label: z.string(), reference: z.boolean() }),
}).nullable()
```

`DocsPageDetail` gains `placement: DocsPagePlacement`.

### API

- `GET …/docs/catalog` → `{ data: DocsCatalog }`.
- `GET …/docs/catalog/sets/:setKey?product=<productKey>` → `{ data: DocsSetMenu }`; without `product`, the Project's own pages; unknown product or set: `projects/not-found`.
- `GET …/docs/pages/:pageRef` and `…/pages/by-key`: add `placement`.
- New files: `docs.catalog.ts` (pure computation, unit-tested without a database) and `docs.catalog.repository.ts` (reads). Controller methods and routes beside the existing reads, guarded by `readDocs`.

### SDK resource (`sdk/src/resources/docs.ts`)

`docs.catalog(org, projectId, options?)`, `docs.setMenu(org, projectId, setKey, { product?: string }, options?)`.

### OpenAPI file

- `apps/api/src/scripts/export-integration-openapi.ts` writes `JSON.stringify(buildIntegrationOpenApi(), null, 2) + '\n'` to `apps/api/openapi/integration.json`.
- `apps/api/package.json` script `"openapi:export": "tsx src/scripts/export-integration-openapi.ts"` (use the runner other scripts in that package use; confirm in `package.json`).
- A test reads the file and fails, naming the script, when it differs from `buildIntegrationOpenApi()`.
- Commit the generated file with the change.

## Steps

1. `DOCS_SETS`, `docsSetForPage` and the mapping test.
2. **Products** (`docs.catalog.ts`): from the Project's non-archived entities, a root application is one with no parent. Products are the entities of kind `application`, `service` or `package` whose parent is a root application, plus each root application that has no child of those kinds. Sort products by name.
3. **Placement**: from a page's entity walk up `parentEntityId` (stop at 50 steps or a repeat) to the first product. A page whose walk ends without a product, or that has no entity, belongs to the Project's own pages (`product: null`). Its doc set is `docsSetForPage` with its generated section's generator when it has one, else its kind; a page with neither (written in the editor) goes to `guides`. Related entities (`DocsPageLink` rows whose target is a software entity) never change placement.
4. **Catalog**: for each product, the reader-visible pages placed in it, counted per set; sets with zero pages are omitted; sets in `DOCS_SETS` order. `overviewPageKey`: the first reader-visible `overview` page bound to the product entity or to a direct child, by navigation order then key. `summary`: the product entity's `summary`. `projectSets`: the same counts for the Project's own pages. `projectOverviewPageKey`: the reader-visible `overview` page bound to an anchor, else the `docs-home` page, else null.
5. **Set menu**: the reader-visible pages of one product and set, grouped by the set's `grouping`:
   - `area`: the nearest ancestor of kind `area` below the product; else group `General`.
   - `api-resource`: the nearest `api-resource` ancestor; else the first path segment of the page's `path` field after `/v1/organizations/{organizationId}/` and an optional `projects/{projectId}/`, title-cased; else `General`. For a generated `openapi` page, one item per snapshot operation, grouped by the same path rule, `anchor` = `operationId`, `title` = `summary` or `METHOD path`, `method` set. For `error-catalog`, one group `Errors` with one item per code, `anchor` = the code.
   - `sdk-resource`: an `sdk-resource` page is its own group's object item; an `sdk-method` page joins the group named by its `resource` field; else `General`.
   - `command`: the first word of the `cli-command` page's `usage` field after the program name; else `General`.
   - `tool-group`, `owner`, `subsystem`: the nearest ancestor of kind `subsystem` (for `subsystem`), the `owner` field (for `owner`), and for `tool-group` the group Phase 19 defines (until then `General`).
   - `none`: one group titled with the set label.
   - **Hand-written pages** (no unit kind) keep their tree inside whichever group they land in: a child follows its parent, `depth` is its distance from the top hand-written page, siblings sort by `navigationOrder` then title. Top-level hand-written pages in the Project's Guides are ordered by the project config's `categoryGroups` (titles matched case-insensitively, as `DocsHomeData` matches them today), then the rest.
   - **Basics** (API reference only, D28): the first group is `Basics` with three generated items when the product has a generated `openapi` page: `Introduction` (anchor `introduction`), `Authentication` (anchor `authentication`) and, when an `error-catalog` page is placed in the same product, `Errors` (anchor `errors`, linking to that page). `Introduction` and `Authentication` anchor into the `openapi` page; 16c renders them from the snapshot's `document.info`, `document.servers`, `document.components.securitySchemes` and the operations' scopes. The `Errors` group of step 5's `error-catalog` rule then lists the individual codes after the resources.
   - **Operation and order** (reference sets only): `data-model` and `sdk-resource` items are `object`. For API items: `POST` on a path not ending in a `{param}` is `create`; `GET` ending in a `{param}` is `retrieve`; `PATCH` or `PUT` is `update`; `GET` not ending in a `{param}` is `list`; `DELETE` is `delete`. For SDK items: the last segment of the method name or title (`issues.create` → `create`; `get` counts as `retrieve`). Items sort: `object`, `create`, `retrieve`, `update`, `list`, `delete`, then the rest by title. Groups sort by title, `General` last. Non-reference sets sort items by navigation order, then title.
   - Fields are read from the page's `fields` section (`parseFieldsMarkdown` exists on the web side; add an equivalent pure parser in the API module if none exists there, and say so in the report).
6. **Reserved keys**: a page key whose first `/`-segment is `maintain`, `new`, `revisions`, `products` or `sets` is rejected with `projects/docs-page-key-reserved` and the message from `guidance/agent-text.md` §3. Unit page keys (`unit-…`) are unaffected.
7. **OpenAPI file**: script, package script, test, generated file.
8. Routes, controller, SDK methods, page detail `placement`.

## Tests

- `docs.catalog.ts`, pure: a Project with anchor `projects-community` and children `projects-api` (service), `mcp-server` (application), `projects-sdk` (package): three products; a page bound to an entity two levels under `mcp-server` is placed in `mcp-server`; a page bound to the anchor and a page with no entity are Project pages; a stub page and an archived page are not counted.
- A hand-written page with two children: the children follow it with `depth` 1; a `categoryGroups` entry orders it first among Project Guides.
- A page with a `DocsPageLink` to another product's entity keeps its own placement.
- A Project with one root application and no children: one product, the root.
- Sets: a product with one `feature` and one `endpoint` page has exactly `knowledge-base` and `api-reference`, in that order.
- API reference menu: items for `POST /v1/organizations/{organizationId}/issues`, `GET …/issues/{issueId}`, `PATCH …/issues/{issueId}`, `GET …/issues`, `DELETE …/issues/{issueId}` and a `data-model` page under the same `api-resource` come out as object, create, retrieve, update, list, delete.
- A generated `openapi` page with three operations yields three items with anchors equal to their `operationId`s.
- SDK reference: `issues.create`, `issues.list` and an `sdk-resource` `Issue` page group under `Issue` as object, create, list.
- `placement` on page detail matches the catalog.
- Reserved key: creating `products/x` fails with `projects/docs-page-key-reserved`; `api/errors` succeeds.
- The OpenAPI file test passes after running the script.

## Verification

```bash
pnpm --filter @876/projects exec vitest run src/docs-templates.test.ts src/types
pnpm --filter @876/projects-api run openapi:export
pnpm --filter @876/projects-api exec vitest run src/modules/docs src/modules/integration
git status --short apps/api/openapi
```

## Report

`plans/progressive-documentation-standard/reports/16a-catalog-read-report.md`.

## Confirmed by the orchestrator (2026-11-14, after Phase 15 at `d05d8328`)

- Generated section owners: `error-catalog` → `hybrid`, `openapi` → `generated-openapi`, `mcp-tool-registry` → `generated-tool-registry`, `typedoc` → `generated-typedoc`, `cli` → `generated-cli`, `config`/`schema` → `generated-schema` (`GENERATOR_OWNER`).
- Phase 2 is not built: `quickstart`, `permissions` and `ui-surface` do not exist in `DOCS_UNIT_KINDS`; leave them out of `DOCS_SETS` (Phase 2 adds them to the sets).
- Software entity fields `summary`, `lifecycle`, `parentEntityId` exist (`sdk/src/types/software.ts`).
- API package scripts run TypeScript with `tsx -C react-server -C projects-source --env-file-if-exists=.env`; use the same flags for `openapi:export`.
- Phase 15 left `loadHiddenDocsPageIds` in the web reader reading each unit page per request. This phase's catalog read must expose enough for 16b to replace it (page ids that are reader-visible), and the report says how.
