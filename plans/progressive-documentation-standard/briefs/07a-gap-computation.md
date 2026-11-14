---
size: large
parent: 07-gaps-and-documentation-runs
dependsOn:
  - 04-required-fields
scopePaths:
  - apps/api/src/modules/docs/docs.coverage.ts
  - apps/api/src/modules/docs/docs.gaps.ts
  - apps/api/src/modules/docs/docs.requirements.repository.ts
  - apps/api/src/modules/docs/docs.reconcile.ts
  - apps/api/src/modules/docs/__tests__
  - sdk/src/types/docs-progressive.ts
forbiddenPaths:
  - apps/api/prisma
  - mcp
---

# Phase 7a: Gap computation

Size: L. Worker: **Sonnet, effort medium**. Parent: `07-gaps-and-documentation-runs.md`. Depends on: Phase 4.

## Goal

One function computes, for a Software Entity and everything under it or for a whole Project, which pages the organization's depth requires and the state of each; coverage totals and entity depth come from the same function. Proven by the API tests below.

## Confirm first (orchestrator, before launch)

- Read `apps/api/src/modules/docs/docs.coverage.ts` in full (`getCoverage` line 16, `getProjectDocsCoverage` line 71, `STATE_RANK`, `DOMAIN_PATTERNS`, `depthState`). State here its inputs, its result type and who calls it (route, SDK resource, web).
- How an entity's source bindings give paths: `ownerEntitiesForPaths` and `ownersForPaths` in `docs.requirements.repository.ts` go from paths to entities; name the query that goes from an entity to its bound paths (`SoftwareBindingLink` with `ownerType` entity).
- Where `SoftwareEntity.docDepth` is written today, so step 5 replaces every hand-set write.

## Context

- `resolveDocsRequirements` (`sdk/src/docs-requirements.ts` line 118) takes paths, the profile and, since Phase 3, a depth, and returns requirements. `evaluateRequirements` (`docs.requirements.ts` line 37) marks each as covered, open or, since Phase 4, `incomplete`.
- `evaluateRunDocs` (`docs.reconcile.ts` line 15) is the existing use of both for a Run's changed paths. This brief does the same for an entity's bound paths.
- Coverage states today: `needs-review`, `possibly-stale`, `stub`, `outline`, `documented` (binding freshness overrides documentation depth).

## Contracts

New file `apps/api/src/modules/docs/docs.gaps.ts`:

```ts
export type DocsGapState = 'missing' | 'stub' | 'stale' | 'incomplete' | 'ok'

export interface DocsGap {
  entityId: string
  entityKey: string
  kind: DocsUnitKind
  unitKey: string | null          // null when the page does not exist yet
  suggestedUnitKey: string        // the key the page should have
  state: DocsGapState
  missingFields: string[]         // only for 'incomplete'
  paths: string[]                 // bound paths that create the requirement, at most 20
  rule: string                    // docs rule id
}

export interface DocsGapsResult {
  depth: DocsDepth
  totals: Record<DocsGapState, number>
  unbound: Array<{ entityId: string; entityKey: string }>   // entities with no source binding
  gaps: DocsGap[]                 // every state except 'ok'
  hasMore: boolean
  nextCursor: string | null
}

export async function computeDocsGaps(input: {
  tenantId: string
  projectId: string
  entityId?: string               // the subtree root; omit for the Project
  depth: DocsDepth
  limit: number                   // at most 50
  startingAfter?: string
}): Promise<DocsGapsResult>
```

The zod schema of the result goes in `sdk/src/types/docs-progressive.ts` as `docsGapsResultSchema`.

## Steps

1. **Bound paths.** For the entity and its descendants (follow `parentEntityId`, at most 500 entities, the existing `DOCS_COVERAGE_ENTITY_LIMIT`), load each entity's bound paths. An entity with none goes to `unbound` and contributes no gap.
2. **Requirements.** Feed each entity's bound paths to `resolveDocsRequirements` with the Project's docs profile and the depth. Add the state requirements that do not come from a path: an `overview` for each application, service and package; a `feature` page for each `feature` entity; a `workflow` page for each `workflow` entity; a `business-rule` page for each `business-rule` entity; a `ui-surface` page for each `ui-surface` entity at depth `extensive`.
3. **State.** For each requirement, find the page as `evaluateRequirements` does. No page: `missing`. Status `stub` or `stale`: that state. Otherwise `missingDocsFields(kind, fields, depth)`: not empty gives `incomplete`, empty gives `ok`. Reuse `evaluateRequirements`; do not write a second evaluator.
4. **Order and paging.** Order gaps by state (`stale`, `missing`, `stub`, `incomplete`), then entity key, then unit key. The cursor is the last gap's `entityId` and `suggestedUnitKey`.
5. **Entity depth.** Add `deriveEntityDocDepth(gapsOfEntity, hasOverviewContent)`: `documented` when the entity has no gap in any state but `ok`; `outline` when its overview page is `ok` or `incomplete` and something else is open; otherwise `stub`. Call it from merge reconciliation (`docs.reconcile.ts`) for the entities whose pages or bound paths the Run touched, and write `docDepth`. Remove hand-set `docDepth` writes found under "Confirm first", except the initial `stub` on creation.
6. **Coverage.** `getProjectDocsCoverage` gains per-entity totals from `computeDocsGaps` in its result. Replace `DOMAIN_PATTERNS` and `domainRank` with ordering by state severity then open-obligation pressure only; D11 removes the 876-specific domain order.

## Tests

In `apps/api/src/modules/docs/__tests__/docs.gaps.test.ts`, against the loopback database:

- An application with one bound route file and no pages: at `standard`, gaps are the `overview` and the `endpoint`, both `missing`; at `basic`, only the `overview`.
- The same after a draft `endpoint` page without its required fields: that gap is `incomplete` with the field names.
- After both pages are complete: `gaps` is empty, `totals.ok` is 2, and `deriveEntityDocDepth` gives `documented`.
- An entity with no binding is in `unbound` and has no gap.
- Paging: 60 gaps with `limit: 50` gives `hasMore: true` and a cursor that returns the remaining 10.
- Coverage: the backfill queue no longer changes order when an entity is renamed to contain "live".

## Verification

```bash
pnpm --filter @876/projects-api exec vitest run src/modules/docs
pnpm --filter @876/projects exec vitest run src/types
```

API types cannot be checked on this host. Re-read your changes for `null` versus `undefined`, BigInt versus number and missing `await`, and say so in the report.

## Report

`plans/progressive-documentation-standard/reports/07a-gap-computation-report.md`.
