# Phase 17: PROJ's first map and clean-up

Orchestrator brief. No worker and no product code change. The orchestrator performs every step through the 876 Projects MCP and records the result. Wave 0; it can run beside Phases 14–16 because it changes only data, but steps 4 and 5 are checked in the reader only after 16b is deployed.

## Goal

PROJ's Software map has products (the Projects web app, the Projects API, the MCP server, the eight76 CLI and the Projects SDK) under one anchor Application; every remaining page is placed under one of them; retired, internal and empty pages are archived; the Projects API reference and the error catalog are generated from the code. Proven by the catalog read and the before-and-after table in the report.

## Decisions that apply

- **D27**: products are Application, Service or Package entities under the Project's anchor Application; pages are placed by walking up their entity's parents.
- **D30**: PROJ holds only this repository's product; internal tooling is not written as Docs pages; retired features are archived; Cloud-only content belongs to `CLOUD`.
- **D28**: the Projects API reference is generated from `apps/api/openapi/integration.json`.
- **D33**: PROJ first.
- **D35**: archive, never delete; folded pages leave aliases; a migration manifest in the report; the PROJ-187 export is the snapshot taken first.

## Confirm first

- How a Docs page is archived (page `lifecycle: 'archived'`): through `POST …/docs/pages/patch` or Maintain. Archive through the same path the Maintain UI uses. Record which.
- What `software_structural_seed` does when an anchor key already exists, and which `kind` it gives each `rootKind`. Run it with a one-root dry run if the tool has none, on a scratch Project, before PROJ.
- `apps/api/openapi/integration.json` exists on `main` (Phase 16a).
- The `876-error-registry` collector's expected `path` (`mcp/src/docs-collectors.ts`, collector `876-error-registry`).

## Steps

0. **Snapshot stored.** Confirm the PROJ-187 export (31 pages, 118 sections, page and revision ids) is stored in PROJ, as an attachment of PROJ-187 or a Plan document. If it is not, store it before any other step. Record the deployed revision of the Projects app and API (Phase 0 recorded it) so the report says which reader the owner saw.
1. **Snapshot before.** Record the catalog (`GET …/docs/catalog`), the readiness counts and the page list for PROJ in the report.
2. **Seed the map** with `software_structural_seed`, Project `PROJ`:

   | | key | name | path | rootKind | kind | profile |
   | - | --- | ---- | ---- | -------- | ---- | ------- |
   | anchor | `projects-community` | Projects Community | `.` | — | application | — |
   | root | `projects-web-app` | Projects web app | `src` | app | application | product-feature |
   | root | `projects-api` | Projects API | `apps/api` | api | service | http-api |
   | root | `mcp-server` | MCP server | `mcp` | app | application | tool-contract |
   | root | `eight76-cli` | eight76 CLI | `cli` | app | application | cli |
   | root | `projects-sdk` | Projects SDK | `sdk` | sdk | package | sdk-library |

   Then set each product's `summary` with `software_entity_upsert` (one sentence, plain words, what a person uses it for). Write the five sentences in the report.
3. **Place the existing entities** with `software_entity_upsert` (`parentEntityId`, with `expectedRevision`):

   | Product | Entities (by current name) |
   | ------- | -------------------------- |
   | Projects web app | Community sign-in with OIDC; Issue overview timeline; Issue Remind me action; Agent execution assignment and runtime display |
   | Projects API | GET guidance version; Guidance admin permissions and attribution; Guidance publication version and audit attribution; POST extension job and extension router mounts; Sign-in methods and OIDC sign-in endpoints; OpenID Connect identity provider; S3-compatible object storage; Delegated execution and Run dispatch; Delegated scope and access requests; Delegation token issuance; Organization agent routing; Typed Brief research workflows |
   | MCP server | Projects MCP server; MCP live guidance and tool-failure help; Orchestrator planning tools; Worker execution task links |
   | eight76 CLI | Antigravity (agy) harness integration |
   | Projects SDK | guidance.version; registerExtensionResources and client.extensions |

   Where a Product Area already exists for a group (definitions plan D03), parent the entity under the area instead and the area under the product.

   Also create one Product Area under the anchor, not under a product: `self-hosting` "Self-hosting and operations" (D27: the Project's own pages). Phase 11a writes the cross-product self-hosting guides there. The OIDC and S3 pages stay where the table puts them; 11a links them from the guides.
4. **Archive** the pages and set the entities' `lifecycle` to `removed`:

   | Page | Why (D30) |
   | ---- | --------- |
   | `.` (`module:./index`), `cli`, `mcp`, `projects`, `sdk` | empty root stubs; products replace them |
   | Live view v2 presence | retired; AGENTS.md forbids Live views returning |
   | Delegation implementation in progress | a progress note, superseded |
   | Claude Code orchestration permissions installer | 876's own development tooling |

5. **Generate reference.**
   - `docs_collect_reference` with `collector: openapi`, `path: apps/api/openapi/integration.json`, `projectId: PROJ`, `entityId`: the `projects-api` entity.
   - `docs_collect_reference` with `collector: 876-error-registry`, the path confirmed above, `entityId`: the `projects-api` entity.
6. **Check placement.** `GET …/docs/catalog` lists five products and no Project pages other than those you meant to bind to the anchor. The MCP server shows Overview and Knowledge base and Guides; the Projects API shows Knowledge base and API reference; the Projects SDK shows SDK reference; the eight76 CLI shows CLI reference. Any surprise is a finding for 16a, not a manual fix.
6a. **Migration manifest (D35).** In the report, one row per PROJ page from the PROJ-187 export (D01–D31): old key, title, action (kept, re-parented, archived), new product and doc set, and the reason (D30 table or "retired"). Every one of the 31 pages appears exactly once.
7. **Note the pages that cite deleted paths** (`src/server/…`, `prisma/…`): list them in the report. Phase 11a rewrites them; Phase 18 makes the reader flag them.
8. **Snapshot after** and the reader screenshots of the hub, one product, the API reference, and Maintain Coverage.

## What the report records

`plans/progressive-documentation-standard/reports/17-proj-first-map-and-clean-up-report.md`: the before and after catalog and readiness counts, every entity changed with its new parent, every page archived, the two reference collections with their page keys and fingerprints, the pages citing deleted paths, and anything that did not place as expected.

## Done when

PROJ's catalog has five products and every page sits where step 3 put it; the API reference and error catalog are generated; no archived page appears to readers.
