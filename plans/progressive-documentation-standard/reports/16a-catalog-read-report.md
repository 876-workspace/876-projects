---
brief: 16a-catalog-read
status: complete
result: The API answers which products a Project has, what the menu of a doc set is, and where a page belongs; the integration OpenAPI document exists as a checked-in file.
worker:
  harness: claude
  model: claude-sonnet-5-5
  effort: medium
attempt: 1
---

# Phase 16a report: Catalog read

## Outcome

complete. `GET …/docs/catalog`, `GET …/docs/catalog/sets/:setKey?product=` and `placement` on page detail exist, with `DOCS_SETS`, the SDK types and resource methods, the reserved page key error, and `apps/api/openapi/integration.json`. Database integration tests did not run here (Docker socket denied; the four `*.integration.test.ts` files in `src/modules/docs` are skipped). Everything else listed under Verification passed.

## Changes

| Path | Change |
| ---- | ------ |
| sdk/src/docs-templates.ts, docs-templates.test.ts | `DOCS_SET_KEYS`, `DocsSet`, `DOCS_SETS`, `docsSetForPage`; test that every `DocsUnitKind` and `DocGeneratorName` maps to exactly one set |
| sdk/src/types/docs-catalog.ts (+test) | `docsCatalogSchema`, `docsSetMenuSchema`, `docsPagePlacementSchema`, `docsSetKeySchema`; exported from `@876/projects/contracts` |
| sdk/src/types/docs.ts (+test) | `DocsPageDetail.placement`; `DOCS_RESERVED_KEY_WORDS`, `isReservedDocsPageKey` |
| sdk/src/resources/docs.ts (+test) | `docs.catalog`, `docs.setMenu` |
| sdk/src/contracts.ts | exports `types/docs-catalog` |
| apps/api/src/modules/docs/docs.catalog.ts (+ `__tests__/docs.catalog.test.ts`) | pure products, placement, counts, set menus |
| apps/api/src/modules/docs/docs.catalog.repository.ts | `listCatalogEntities`, `listCatalogPages`, `loadMenuPages` |
| apps/api/src/modules/docs/docs.reads.ts, docs.reads.repository.ts | `readCatalog`, `readSetMenu`, `placement` in `retrieveDetail`; `READER_PAGE` and `STUB_UNIT_PAGE` exported |
| apps/api/src/modules/docs/docs.controller.ts, docs.routes.ts, docs.schemas.ts | `catalog`, `catalogSet`, guarded by `readDocs` |
| apps/api/src/modules/docs/docs.apply.ts, http/errors.ts | `projects/docs-page-key-reserved` (422) for a new page key whose first segment is reserved |
| apps/api/src/scripts/export-integration-openapi.ts, package.json, openapi/integration.json | `openapi:export`, generated file |
| apps/api/src/modules/integration/__tests__/integration.openapi.test.ts | fails, naming the script, when the file differs from `buildIntegrationOpenApi()` |
| .prettierignore | `apps/api/openapi/integration.json` is written byte-exact |
| existing docs tests | `docs.reads.test.ts`, `docs.reads.routes.test.ts`, `docs.apply.test.ts` mock the new repository and cover the new behaviour |

## How it works now

Start with `docs.catalog.ts`. `createPlacer(entities)` finds products (`findProducts`) and places a page: walk `parentEntityId` from the page's entity (50 steps, repeat-safe) to the first product, else the Project; the doc set is `docsSetForPage` with the page's generator, else its kind, else `guides`. `buildCatalog` counts per product and set in `DOCS_SETS` order and picks overview keys. `selectPlacedPages` plus `buildSetMenu` produce one menu: groups by the set's `grouping`, hand-written pages keep their `parentPageId` tree (`depth`), generated `openapi` and `error-catalog` pages expand to one item per operation or code (anchor = operation id or code), `Basics` comes first in the API reference, and reference sets order items object, create, retrieve, update, list, delete, then title.
The repository selects pages with the reader's own `READER_PAGE` filter and `NOT STUB_UNIT_PAGE`; it reads only the fields section and generated snapshot of the pages in the requested menu. A page's generator is read from its generated sections (`generatorForSections`): the stored renderer, else an owner only one generator uses.

## Contracts added or changed

- `GET /v1/organizations/:org/projects/:project/docs/catalog` and `…/catalog/sets/:setKey?product=<productKey>` as in the brief; unknown set or product: `projects/not-found`.
- `DocsPageDetail.placement` is required (nullable). It is computed for every readable page, including pending ones; it is never null today.
- Error `projects/docs-page-key-reserved` with the text from `guidance/agent-text.md` §3.

## Decisions taken and deviations

- `statistics` is not in `DOC_GENERATOR_NAMES`, so it is not in `DOCS_SETS.generators`. Statistics pages are `metric` pages placed by kind. Adding it to the names would touch `GENERATOR_OWNER` and the snapshot union.
- `job` has no row in D27's table; it is placed in `internals` with `job-registry`.
- Path rule for API groups also strips a leading `/v1` and the `integration/` prefix, and strips `projects/{projectId}/` only when more path follows. Without that every integration operation (`/v1/integration/goals`) would be `General`.
- `Basics` is pinned first; the error code group `Errors` goes after the resources and after `General`; other groups sort by title with `General` last.
- Entity groups use the nearest ancestor strictly above the page's entity for `api-resource`, and the entity itself or an ancestor for `area` and `subsystem`. Group keys are slugs of the title, so `Issues` from an entity and from a path merge.
- An `sdk-method` joins the group of the `sdk-resource` page on the same entity, else the group named by its `resource` field.
- `mcp-tool-registry` pages are one item in `General` until Phase 19 defines tool groups; `cli` generated pages are one item likewise.
- Product with no pages stay in `products` with empty `sets`; 16b may hide them.
- `parseFieldsMarkdown`: the web one lives in `src/` and cannot be imported, so an equivalent pure parser is in `docs.catalog.ts`.

## For 16b

- Reader-visible pages: every visible page appears as an item (`pageId`) in exactly one menu, the one of its `placement`, so the union of `catalog/sets` menus replaces `loadHiddenDocsPageIds`. A cheaper listing is not added; if 16b needs one, add a `visible` filter to `GET …/docs/pages` using `READER_PAGE` without stubs. Placement hides only stubs, unpublished and archived pages; `isDocsPageHidden` also hides pages whose rendered blocks are empty, which the catalog does not.
- The Project's `api` page (parent of `api/reference` and `api/errors`, created by the reference collector) has no kind or entity, so it lands in the Project's Guides. The `http-api` entity the collector creates has no parent, so the generated API reference is a Project page unless it is parented under a product.
- `src/` test fixtures that build `DocsPageDetail` by hand (docs-reader, docs-mobile, docs-units, markdown route, `[...key]/page` tests) need `placement` to typecheck; not edited (forbidden path).

## Verification

| Command | Result | Observed |
| ------- | ------ | -------- |
| `pnpm --filter @876/projects exec vitest run src/docs-templates.test.ts src/types` | 9 files, 192 tests passed | observed |
| `pnpm --filter @876/projects exec vitest run` | 207 files, 1942 tests passed | observed |
| `pnpm --filter @876/projects-api run openapi:export` | wrote `apps/api/openapi/integration.json` | observed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/docs src/modules/integration` | 31 files passed, 4 skipped (DB integration, Docker denied); 283 tests passed | observed, DB tests could-not-run-here |
| `git status --short apps/api/openapi` | `?? apps/api/openapi/` (new, to be committed) | observed |
| eslint on changed API files | clean | observed |
| tsc limited to changed files (scratch tsconfig, 3.5 GB cap) | no errors in changed files; unrelated pre-existing errors elsewhere in `modules/delivery`, `modules/agent-sessions` | observed |
| `vitest run src/http` (API) | 2 failures in `client-compatibility.test.ts`, unrelated to this change | observed |

## Orchestrator review (attempt 1)

No findings. Re-run by the orchestrator (observed): SDK docs-templates and types 192 passed; API docs and integration 283 passed / 39 skipped (4 database integration files could not run: Docker socket denied); `openapi:export` ran and the file test passes; `git diff --check` clean. Not run: type-checks beyond the worker's limited `tsc` (host OOM). Carried to 16b: hand-built `DocsPageDetail` fixtures in `src/` tests need `placement`; the hidden-page loop in the web reader can be replaced by the catalog's menus. Carried to Phase 17: the generated API reference lands in Project Guides until the `http-api` entity is parented under a product.
