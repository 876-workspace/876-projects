# Phase 3: Reference navigation

Decisions: D06, D07. Read `research/code-map.md` §8–13. Read PD-D28 (`plans/progressive-documentation-standard/decisions/D28-…`).

## Goal

The API, SDK, CLI and MCP menus read like Stripe's:

- Basics first, then Category › Resource › "The X object", "Create an X", …;
- human labels, Title Case groups, no method badges;
- web app routes and internal mounts placed in For maintainers;
- one item per operation for legacy multi-operation pages;
- MCP tools and errors labelled in words.

## Confirm first

- The menu contract and every fallback in `docs.catalog.ts` (code map §8–9).
- Phase 0 found: `integration.json` has 22 operations, each with `summary` and `operationId`, **no `tags`** and **no `servers`**. Groups therefore come from the path (for example `/v1/integration/projects/{projectId}` → "Projects"). Do not edit `buildIntegrationOpenApi()`.
- Tool and error titles (code map §11–12).
- How an `endpoint` page's path and source distinguish web app routes from the Express API (code map §13).

## Owns

`apps/api/src/modules/docs/docs.catalog.ts`, `docs.catalog.repository.ts`, their tests, `sdk/src/types/docs-catalog.ts` (menu contract), `src/features/docs/components/docs-set-menu.tsx` and its tests. `sidebarLabel` and `audience` are added to the unit schema by Phase 5; read them when present.

## Steps

1. **Label (API).** Compute `label` for every menu item, in D06's order (as amended in Phase 0):
   1. `sidebarLabel`;
   2. for create, retrieve, update, list and delete: computed "Create a/an <noun>", "Retrieve a/an <noun>", "Update a/an <noun>", "List all <plural>", "Delete a/an <noun>", using the resource's singular noun with a/an by its first sound (a small exceptions list: "an hour", "a user");
   3. other operations: the OpenAPI `summary` without its trailing full stop (all 22 `integration.json` operations have one; for example "Create a project.");
   4. the page title if it contains no HTTP method, no `/` path and no banned word (D06 rule 5);
   5. otherwise the title, placed in the group **Other operations** and flagged as a Maintain finding.
2. **Group (API).** In D06's order: OpenAPI tag, then nearest `api-resource` entity name, then path segment as a Title Case plural. Add `category` from the resource's Product Area when one exists. Group titles never come out as "Api", "Auth" or "Internal".
3. **Audience (API).** Compute `audience` per D07 when not stored. `internal` pages are placed in the For maintainers set:
   - group **Web app routes** for Next.js routes (path starts `/api/` or source under `src/app/api/`);
   - group **Internal routes** for Express mounts absent from the OpenAPI document.
   - They never appear in API reference. MCP transport pages go to For maintainers.
4. **Virtual operations (API).** When an `endpoint` page's structured fields list several method and path pairs, emit one item per pair. Each has its own label (step 1) and an anchor `#op-<method>-<slug>`. The reader renders those anchors on the page from the same fields. Coordinate the anchor format with Phase 4 through the menu contract.
5. **MCP tools and errors.**
   - An MCP tool's label is its registry title, or the first clause of its description (≤ 6 words), and its group is its registry category when present.
   - An error's label is its human title, or a sentence-cased form of the code with underscores removed ("Rate limit exceeded").
   - The raw name and code stay on the page.
6. **Order.** Within a resource: object, create, retrieve, update, list, delete, then other items alphabetically by label (PD-D28 order kept).
7. **Menu (web).**
   - Render `label`. No method badge.
   - Group titles in Title Case, at normal weight and small size, never uppercase.
   - Labels wrap to at most two lines with CSS line clamp and a full-text `title` attribute.
   - No horizontal scroll. The active item scrolls into view on load.
   - Category headings above their resources.

## Tests

- API unit tests over the fixtures:
  - the fleet page goes to For maintainers › Web app routes;
  - the OIDC page gives three items with anchors;
  - an OpenAPI operation with a summary uses it;
  - "GET guidance version" becomes "Retrieve the guidance version" or goes to Other operations;
  - no group title is all caps.
- Web tests for the menu: no badge, clamp, active item.
- Run the API docs tests and web menu tests (code map §22).

## Done when

Plan §6, Phase 3 row.
