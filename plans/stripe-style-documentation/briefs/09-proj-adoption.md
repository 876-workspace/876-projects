# Phase 9: PROJ adoption (orchestrator, after deploy)

Decisions: D16, D02, PD-D35. Base: `plans/progressive-documentation-standard/briefs/17-proj-first-map-and-clean-up.md`, steps 0–8, with the changes below. No worker. Production data. Read-only until the owner approves.

## Changes to brief 17

- Step 3 (place entities): pages that D07 computes as `internal` stay as they are. Phase 3 places them in For maintainers. They are not archived unless retired.
- Step 4 (archive): only retired pages (Live view, removed features) and empty stubs. List each with its reason.
- Step 5 (generate reference): run the OpenAPI (`apps/api/openapi/integration.json`), error catalog, TypeDoc (SDK) and MCP tool registry collectors through `docs_collect_reference`.
- **New step 2a: the manifest.** Before steps 2–5 change anything, write `reports/09-manifest.md`. It lists every PROJ page with its id, title, current product and set, new product and set, and keep, move or archive, plus each entity to create or re-parent. Show it to the owner. Proceed only on his approval, recorded with his words.
- No `docs_write` of prose, no section edits, no title edits (D02). Generated pages are created by collectors only.

## Done when

Plan §6, Phase 9 row. The report includes before and after catalog snapshots, the manifest with the owner's approval, and reader screenshots of the hub, one product, the API reference and the MCP tools set.
