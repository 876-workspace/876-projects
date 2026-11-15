---
size: medium
parent: 08-reader
dependsOn:
  - 08b-trust-line
  - 07b-docs-gaps-tool
scopePaths:
  - src/features/docs
  - src/app/(app)/projects/[projectId]/docs
  - src/lib/client
forbiddenPaths:
  - apps/api
  - sdk
---

# Phase 8c: Coverage view

Size: M. Worker: Gemini Flash High. Parent: `08-reader.md`. Depends on: 08b and 07b accepted.

## Goal

A person sees, for each Application and Product Area of a Project, how much is documented and what is missing, and can ask for an area to be documented. Proven by the web tests below.

## Confirm first (orchestrator, before launch)

- Whether a coverage view already exists in the web app: `grep -rn "coverage" src/features/docs src/app --include=*.tsx`. `getProjectDocsCoverage` exists in the API; record here whether the web calls it and where. If a view exists, this brief extends it and does not add a second.
- How the web client calls the Docs API (`src/lib/client`) and the SDK method added in 07b (`docs.gaps`).
- How an Issue is created from the web with a linked Software Entity (the client call and the link type), for step 4.
- The reader's routes under `src/app/(app)/projects/[projectId]/docs/`; a new page there follows the same file conventions. Read the matching guide in `node_modules/next/dist/docs/` before adding a route.

## Context

- `docs.gaps` returns `{ depth, totals, unbound, gaps, hasMore, nextCursor }` and `templates` (07a, 07b). `totals` has the keys `missing`, `stub`, `stale`, `incomplete`, `ok`.
- Labels, exactly: `plans/progressive-documentation-standard/guidance/agent-text.md` §6: `Coverage`, `{n} of {total} pages verified`, `Not documented yet`, `Document this area`.
- `.agents/rules/frontend/index.md`: the rows for pages, data loading and UI copy.

## Decisions that apply

- **D11**: "Coverage is the same computation, totalled per Application and Product Area… The reader offers 'Document this area' on an entity whose coverage is incomplete; it creates an Issue with the entity linked. It does not launch an agent… Paths that no entity owns cannot be counted."
- **D17**: coverage informs; it blocks nothing.

## Steps

1. Extend the `Coverage` section of Maintain (Phase 15 placed it there; Phase 16b added `Product` and `Doc set`). Readers never see it (D31). Do not add a second coverage page.
2. Above the existing table, it lists each product, and under it each Product Area, with: the entity's documentation depth (`stub`, `outline`, `documented`, with the definition from `docsEntityDepthVocabulary` as tooltip), the line `{n} of {total} pages verified`, and counts for missing, stale, stub and incomplete pages when they are not zero.
3. Selecting a row shows that entity's gaps from `docs.gaps`: the page kind, the page it should be, its state and, for `incomplete`, the missing fields. Paging uses `nextCursor`.
4. A row whose totals are not all `ok` has the action `Document this area`. It creates an Issue in the Project titled `Document {entity name}`, with the work kind `documentation` and the entity linked, and shows the new Issue's identifier with a link. It launches no agent and creates no Brief.
5. Entities in `unbound` are listed last under the text `No source is linked to these yet, so what they are missing cannot be worked out.`
6. A Project with no Software map shows `Not documented yet` and nothing else.
7. Rows whose readiness carries `needsRewriting` (Phase 4, D34) show the note `Needs rewriting` beside their state.

## Tests

- A Project with one documented and one partly documented Area renders both rows with the right counts.
- Selecting the second row lists its gaps, including the missing fields of an incomplete page.
- `Document this area` calls the Issue creation client once with the entity link and the work kind `documentation`.
- The totals shown equal the `totals` of the `docs.gaps` response used as the fixture.

## Verification

```bash
pnpm exec vitest run src/features/docs "src/app/(app)/projects/[projectId]/docs"
pnpm exec eslint src/features/docs
```

## Report

`plans/progressive-documentation-standard/reports/08c-coverage-view-report.md`.
