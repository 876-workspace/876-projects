# Phase 7: Gaps and documentation Runs (index)

What documentation an entity is missing is computed by the server, an agent can ask for it, and a person can have an area documented without changing its code.

## Decisions that apply

- **D11**: "coverage already exists and is extended, not rebuilt… The gap computation is added to that module and reuses its states and queue; `docs_gaps` is the MCP tool over it; a documentation Run takes its work from the backfill queue." New brief kind `documentation`.
- **D10**: the first map is five fixed steps: detect, map, generate, outline, report.
- **D02**: entity depth `documented` means every page the organization's depth requires exists and none is a stub or stale; it is computed, not set by hand.
- **D07**: a page with missing required fields has the state `incomplete`.
- **D17**: nothing here blocks work or prescribes a workflow.

## Child briefs

| Brief | What | Worker |
| ----- | ---- | ------ |
| `07a-gap-computation.md` | The computation in `apps/api/src/modules/docs/docs.coverage.ts`, and entity depth derived from it | **Sonnet, effort medium** |
| `07b-docs-gaps-tool.md` | API route, SDK method and the MCP tool `docs_gaps` | Gemini Flash High |
| `07c-documentation-briefs-and-first-map.md` | Brief kind `documentation`, its Brief and report templates, and the guide sections for the first map and documentation Runs | Gemini Flash High |

Order: 07a, 07b, 07c.

## Done when

`docs_gaps` for an entity with one missing and one incomplete page lists both with their templates; after both are written it lists nothing and the entity's depth is `documented`; a Brief of kind `documentation` is accepted and its report is checked against the documentation report template.
