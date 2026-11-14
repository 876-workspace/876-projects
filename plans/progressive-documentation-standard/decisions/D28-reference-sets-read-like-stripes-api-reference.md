---
id: D28
status: accepted
date: 2026-11-14
extends: D25
---

# D28: A reference doc set reads like Stripe's API reference, and is generated first

## Context

The owner wants "Projects API reference" on the Docs hub to open "the Stripe style API reference". D25 fixed the layout of one reference page (description and types in the centre, code on the right). It did not say how a whole reference is navigated or where its content comes from.

What exists:

- The Projects integration API has an OpenAPI 3.1 document built from typed operations: `buildIntegrationOpenApi()` in `apps/api/src/modules/integration/integration.openapi.ts`, served at `GET …/openapi.json` (`integration.routes.ts`). It covers Issues, Projects, Goals, time entries and webhooks.
- `docs_collect_reference` with collector `openapi` reads an OpenAPI 3 JSON or YAML file from the repository (`mcp/src/docs-collectors.ts`, `collectOpenApi`), stores a snapshot and renders one generated page bound to a `subsystem` entity keyed `http-api` (`apps/api/src/modules/docs/docs.collectors.ts`). The reader renders it with `DocsReference` and `DocsApiExplorer` (`src/features/docs/components/docs-reference.tsx`). Nothing writes the integration document to a file.
- `endpoint`, `sdk-method` and `sdk-resource` pages written by agents exist (PROJ has four).
- The generator `mcp-tool-registry` is declared in `sdk/src/doc-generator-contracts.ts` but not implemented; plan §9 left it out. The owner names the MCP server as a product he expects to see documented.

## Decision

- A reference doc set (API reference, SDK reference, CLI reference, MCP tools) has a left menu of **resources**, each listing its object first and then its operations in the order: create, retrieve, update, list, delete, then the rest alphabetically (D25).
  - API reference: the resource is the nearest `api-resource` entity above the page; failing that, the first path segment after `/v1/organizations/:organizationId/` (and after `projects/:projectId/` when present), title-cased. The operation name comes from the method and path: `POST` on a collection is create, `GET` on an item is retrieve, `PATCH` or `PUT` is update, `GET` on a collection is list, `DELETE` is delete.
  - SDK reference: the resource is the `sdk-resource` page's `name` or the `sdk-method` page's `resource` field; the operation name is the last segment of the method (`issues.create` is create).
  - Generated sections (OpenAPI, error catalog, MCP tools) appear in the menu as one item per operation, linking to an anchor inside the generated page.
  - The API computes the menu, the grouping and the order. The web renders it.
- **Basics first.** Like Stripe's reference, every API reference set opens with a group `Basics` before the resources: `Introduction` (the OpenAPI document's `info.description`, its server URLs, and the product's overview purpose), `Authentication` (its `securitySchemes` and the scopes its operations require), and `Errors` (the error catalog's codes). They are generated items, not written pages; the text lives in the code that builds the OpenAPI document and the error registry.
- **Client languages.** When an operation has examples in more than one language (a generated `curl` request and a TypeScript SDK example from the matching `sdk-method` page), the right column shows them as tabs. The chosen language is remembered per viewer in the browser and applies on every page.
- Each operation is shown in D25's two-column layout. For a generated OpenAPI operation the right column shows the method and path, a `curl` request built from the operation's parameters and example values, and the first documented response example.
- **Generated first.** The Projects API reference comes from the integration OpenAPI document. A script writes it to `apps/api/openapi/integration.json`, a test fails when the file differs from `buildIntegrationOpenApi()`, and `docs_collect_reference` reads that file. The SDK reference comes from TypeDoc (Phase 6a). The MCP tools reference comes from the `mcp-tool-registry` generator, brought into scope as Phase 19.
- Written reference pages (`endpoint`, `sdk-method`) stay: they add purpose and examples to what is generated, and they are placed in the same menu.

## Revisions

- 2026-11-14, after comparing with the ChatGPT plan (`research/2026-11-14-chatgpt-plan-comparison.md`): added the `Basics` group and client language tabs, both from Stripe's API reference. A version selector is not added: versioned Package documentation is a follow-up (D24).

## Why

Stripe's reference is usable because the menu has the same shape everywhere (resource, then object, then the five standard operations) and every operation has the same two columns. Generating it from the contract keeps it complete and correct without anyone writing it.

## Rejected

- One reference page per generated operation: tens of near-identical pages to keep in step with the snapshot; anchors inside the generated page give the same navigation.
- Generating the Projects API reference from the internal `/v1` routes: they have no OpenAPI document and are not the public contract; the SDK reference covers them.
- Leaving MCP tools for later: the owner named the MCP server; without its tool list it has no reference.
