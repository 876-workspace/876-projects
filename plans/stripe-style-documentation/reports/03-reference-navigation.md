# Phase 3 report: reference navigation

2026-11-16 · Claude Opus (orchestrator session, implemented in place at the owner's request) · Run `imprun_81e630ef23cb438ea4134ab3491b3a7e`, Brief `impbrf_949507193f904d1d91a7532d7fa47600`.

## Summary

The API computes a reader label for every menu item, groups in Title Case with reader words, categories from Product Areas, the audience of every written endpoint page, and one item per operation for pages that cover several. Internal routes move to For maintainers. The web menu shows labels with no method badge, Title Case group headings at normal weight, two-line clamped labels with a tooltip, no sideways scroll, and scrolls the active item into view.

## Files changed

- `sdk/src/types/docs-catalog.ts` (additive): `DOCS_ENDPOINT_AUDIENCES`; group `category?`; item `label?`, `audience?`, `review?`.
- `apps/api/src/modules/docs/docs.catalog-labels.ts` (new, pure): `apiPathParts`, `apiGroupTitle`, `singular`, `article`, `standardOperationLabel`, `passesTitleRules`, `summaryLabel`, `apiOperationLabel`, `endpointOperations`, `operationAnchor`, `operationKey`, `endpointPlacement`, `mcpToolLabel`, `errorLabel`.
- `apps/api/src/modules/docs/docs.catalog.ts`: `CatalogPage.endpoint`; `place()` sends internal endpoints to `internals`; `apiResourceFromPath` strips `/api` and `/internal` mounts and uses reader group words; labels on every item; endpoint pages expand to one item per operation; Other operations group; categories; sort by label.
- `apps/api/src/modules/docs/docs.catalog.repository.ts`: `listCatalogPages` computes `endpoint` for written endpoint pages (`endpointPlacements`), `openApiPageIds`.
- `apps/api/src/modules/docs/docs.reads.ts`: page detail placement uses the same audience (one block in `retrieveDetail`; Phase 2 owns the rest of this file).
- `src/features/docs/components/docs-set-menu.tsx` and new `docs-menu-active-scroll.tsx` (client, scroll only).
- Tests: `apps/api/src/modules/docs/__tests__/docs.catalog.test.ts`, `docs.reads.test.ts` (mock), `sdk/src/types/docs-catalog.test.ts`, `src/features/docs/components/docs-catalog-ui.test.tsx`.

## Decisions applied

D06 (labels, groups, categories, no badge, wrapping), D07 (audience placement, virtual operations), PD-D28 order kept.

## How it works now

**Label, in order (D06 as amended in Phase 0):**

1. `fields.sidebarLabel` (not for one of several operations on a page);
2. computed for create, retrieve, update, list and delete: "Create a/an <noun>", "List all <plural>", from the api-resource entity's name when the page has one, otherwise from the path resource when the path is `/resource` or `/resource/{id}`. A GET on a named part of a resource is "Retrieve the <resource> <part>" or, when the part is plural, "List all <resource> <part>" (for example "Retrieve the guidance version");
3. the OpenAPI `summary` without its full stop, cut at a comma or a "visible to / for the / that / which" clause when over six words;
4. the page title when it passes the title rules (no HTTP method, path, file name, code identifier, all-capitals word or banned word; at most 65 characters);
5. otherwise the title (or, for one of several operations, a phrase from the path) in **Other operations**, with `review: 'label'` for Maintain.

**Groups:** the api-resource entity's name, else the path resource after the mount prefixes (`/v1`, `/api`, `/internal`, organization, Project, `integration`) in Title Case; `auth`, `oauth` and `oidc` read "Sign-in". `category` is the Product Area above the api-resource entity. Group order: Basics, then by category, then title; Other operations, then General, then Errors last.

**Audience (`endpointPlacement`):** a stored `fields.audience` wins. Otherwise a path under `/api/` or a source under `app/api/` or `pages/api/` is internal (Web app routes); an MCP path or a non-HTTP method is internal (Internal routes); with an OpenAPI document, a listed operation is public and an unlisted one internal (Internal routes, `review: 'audience'`); with no OpenAPI document the page stays public, with `review: 'audience'`. Internal endpoint pages are placed in For maintainers and grouped by that group; they never appear in the API reference. The page detail's placement uses the same rule.

**Virtual operations:** `fields.operations` ([{method, path}]) or `method` and `path` listing the same number of entries give one item each, anchored `op-<method>-<path slug>`, for example `#op-post-v1-auth-oidc-begin`. Phase 4 renders these anchors on the page.

**MCP tools and errors:** a tool's label is its title (none exist yet), else its description's first clause when six words or fewer, else its name in words ("Goal create"). An error's label is its title (none exist yet), else the last part of its code in sentence case ("Rate limit exceeded"). The raw name and code stay as the anchor and on the page.

## Fixture results (`plans/.../fixtures/screenshot-fixtures.md`)

| Fixture | Result in tests |
| ------- | --------------- |
| F1 fleet | Placed in `internals`; For maintainers › Web app routes › "Retrieve the delivery fleet"; absent from the API reference |
| F2 sign-in | Three items with anchors `op-get-v1-auth-methods`, `op-post-v1-auth-oidc-begin`, `op-post-v1-auth-oidc-complete`; the first is "List all auth methods" under Sign-in; the OIDC steps have no rule-derived label and sit in Other operations as "Auth oidc begin" and "Auth oidc complete", flagged |
| F4 set | No all-capitals group, no "Api", "Auth" or "Internal"; "GET guidance version" → Guidance › "Retrieve the guidance version"; the MCP handler is in For maintainers › Internal routes; "Delivery HTTP Router and Controller" is in Other operations, flagged |
| integration.json sample | "Create a project", "Retrieve a project", "List all projects", "Create a webhook endpoint", "Send a test event to a webhook endpoint" |

## Checks

| Command | Result | Status |
| ------- | ------ | ------ |
| `cd apps/api && npx vitest run --maxWorkers=2 src/modules/docs` | 32 files passed, 4 skipped (DB suites), 317 tests passed before the new tests; `docs.catalog.test.ts` alone 55 passed after | observed |
| `npx vitest run --config vitest.config.ts --maxWorkers=2 src/features/docs "src/app/(app)/projects/[projectId]/docs" src/features/projects/docs "src/app/(app)/docs"` | 35 files, 206 tests passed | observed |
| `cd sdk && npx vitest run --maxWorkers=2 src/types/docs-catalog.test.ts` | 4 passed | observed |
| `tsc` scoped: SDK contract | exit 0 | observed |
| `tsc` scoped: `docs.catalog.ts`, `docs.catalog-labels.ts`, `docs.catalog.repository.ts`, `docs.reads.ts` | 0 errors in these files; errors reported in untouched files of the scoped program (`docs.changes*.ts`, `docs.known.ts`) | observed |
| `tsc` scoped: `docs-set-menu.tsx`, `docs-menu-active-scroll.tsx`, `docs-catalog-ui.test.tsx` | 0 errors | observed |
| "No menu label exceeds two lines at 280 px" in a browser | CSS `line-clamp-2` and `overflow-x-hidden` asserted in tests; browser check belongs to Phase 10 | not run |

## Deviations

- **No OpenAPI document means public.** D07 says an endpoint absent from the OpenAPI document is internal. PROJ has no generated OpenAPI page yet (Phase 9), so that rule would move every written Express endpoint, including "GET guidance version", out of the API reference. Absence is judged only when the Project has an OpenAPI document; otherwise the page stays public and is flagged `review: 'audience'`.
- **"Retrieve the <resource> <part>"** extends the computed rule to a GET on a named part of a resource, to produce F4's "Retrieve the guidance version". Fleet becomes "Retrieve the delivery fleet", not D06's illustrative "Retrieve fleet status" (that one needs a `sidebarLabel`).
- **`review` on menu items** is the "flagged in Maintain" signal. Nothing in Maintain shows it yet.
- **`docs.reads.ts`** (Phase 2's file) gained the audience lookup for page detail placement, so the page's doc set agrees with the menu.
- **`docs-menu-active-scroll.tsx`** is a new client file, not named in the brief; the menu itself stays a server component.

## Left for other phases

- Phase 4: render `#op-<method>-<slug>` anchors on endpoint pages from the same `endpointOperations` pairs, and fix Basics' `#introduction` and `#errors` (code map §8).
- Phase 1: the set view's own item list (`docs-set-view.tsx`) still shows `item.title`; use `docsMenuLabel(item)`.
- Maintain: show items with `review`.
- MCP tool titles and error titles do not exist in the registries; adding them would improve labels (separate work).
