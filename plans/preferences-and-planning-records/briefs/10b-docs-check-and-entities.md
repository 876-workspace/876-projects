# Phase 10b: Decisions in `docs_check` and on software entities

Size: S. Worker: Gemini (agy2). Index: `briefs/10-decisions-docs-software.md`. Depends on 10a (accepted).

## Goal

`docs_check` tells agents which Decisions govern the paths they changed, and which doc pages are stale because a linked Decision changed. Software entities expose their governing Decisions. Proven by the API and MCP tests below.

## Context

- `checkUnits(organizationId, projectRef, input)` (`apps/api/src/modules/docs/docs.units.ts` ~51): `input.paths` = `{ path, hash? }[]`, and the result is parsed with `docsCheckUnitsResultSchema` (`sdk/src/types/docs-units.ts` ~78). The project's repository: check whether `input` carries `repositoryId`. If not, use the project's only repository (`ProjectRepository`), as 09a's resolver does (`resolveChangeRepository` in `apps/api/src/modules/delivery/delivery.attribution.ts`).
- `listForTarget(organizationId, { targetType: 'code-path', targetId: '<repositoryId>:<path>' })` (04c) returns applied Decisions for one path.
- Stale doc pages linked to Decisions: `DocsSection.possiblyStale` (10a) plus `DecisionReference` with `targetType: 'doc'`.
- MCP `docs_check` registration and formatting: `mcp/src/docs-unit-tools.ts` ~174. Find the function that formats the result text.
- Software entities: `apps/api/src/modules/software/software.routes.ts` (GET routes ~9–44; find the entity retrieve route and its controller).
- Texts: `guidance/runtime-text.md` §13.

## Scope

You may change only: `apps/api/src/modules/docs/docs.units.ts` (`checkUnits`), `sdk/src/types/docs-units.ts` (result schema), `apps/api/src/modules/software/software.routes.ts` and its controller (one route), `sdk/src/resources/*` (one software method; find the software resource file), `mcp/src/docs-unit-tools.ts` (formatting) and tests.

## Steps

1. **Result schema** gains:

```ts
  decisions: z.array(z.object({
    path: z.string(),
    decisions: z.array(z.object({ id: z.string(), displayId: z.string().nullable(), planKey: z.string().nullable(), title: z.string(), status: z.string() })),
  })).default([]),
  staleFromDecisions: z.array(z.object({ pageId: z.string(), title: z.string(), decisionIds: z.array(z.string()) })).default([]),
```

2. **`checkUnits`**:
   - **Governing Decisions**: for each input path, `listForTarget(org, { targetType: 'code-path', targetId: \`${repositoryId}:${path}\` })`, keeping `accepted` and `proposed` Decisions. Cap at 20 paths with Decisions; skip when no repository is known.
   - **Stale pages**: find doc pages in the project that have at least one `possiblyStale` section **and** at least one `doc` reference from a Decision that is `superseded`, `rejected`, or has `updatedAt` later than the page's last published revision. Use the field that exists; check `DocsPage` and the revision models for a published timestamp. If no such field exists, use any Decision updated after the stale section's `updatedAt`, and note it. Return `{ pageId, title, decisionIds }`, capped at 50.
   - Never fail `docs_check` because of these additions: wrap them in `try` and return empty arrays on error.
3. **Software entity route**: `GET /software/entities/:entityId/decisions` → `listForTarget(org, { targetType: 'software-entity', targetId: entityId })`. Use the same middleware as the other software GET routes. Add the SDK method `software.entityDecisions(org, entityId)`.
4. **Runtime text §13** is already in `guidance/runtime-text.md` (written by the orchestrator). Copy its lines exactly; do not edit that file.

5. **MCP formatting**: append those lines in `docs_check`'s text result. The decision labels in the stale-page line need Decision titles; the API returns only ids for stale pages, so add `labels: string[]` next to `decisionIds` in the schema and API, built the same way as in the per-path line.

## Tests to write

1. `checkUnits`: a path governed by an accepted D03 code-path reference returns it; a page with a stale section and a superseded linked Decision is listed; errors in the decision lookup still return the normal result with empty arrays.
2. The entity decisions route returns direct references.
3. MCP: the exact §13 lines for one path and one stale page.

## Done when

- `pnpm --filter @876/projects-api exec vitest run src/modules/docs src/modules/software` passes (list the files). Observed.
- `pnpm --filter @876/projects-mcp exec vitest run src/docs-unit-tools.test.ts` passes, and the MCP typecheck is clean. Observed.

## Report

`plans/preferences-and-planning-records/reports/10b-docs-check-and-entities-report.md`.
