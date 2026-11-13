---
size: medium
parent: 13-known-and-next
dependsOn:
  - 12-process-guide-and-record-sections
  - 07a-gap-computation
scopePaths:
  - apps/api/src/modules/docs/docs.known.ts
  - apps/api/src/modules/docs/docs.brief.ts
  - apps/api/src/modules/docs/index.ts
  - apps/api/src/modules/docs/__tests__
  - apps/api/src/modules/delivery/delivery.context-service.ts
  - sdk/src/types.ts
forbiddenPaths:
  - apps/api/prisma
  - mcp
---

# Phase 13a: What is known

Size: M. Worker: **Sonnet, effort medium**. Parent: `13-known-and-next.md`. Depends on: Phase 12 and 07a accepted.

## Goal

`brief_context` and `execution_context` include a bounded block, "What is known", naming the pages, governing Decisions and undecided questions of the entities that own the scope paths. Proven by the API tests below.

## Confirm first (orchestrator, before launch)

- In `apps/api/src/modules/delivery/delivery.context-service.ts`: the function that builds the Brief context (the result has `docs: docs.BriefDocs`, line ~154, set near line 1227) and the function that builds the Execution context and its `markdown`. Name both here.
- What `software_context` returns and which service function builds it (`apps/api/src/modules/software`), so this brief reuses its entity lookup.
- How governing Decisions of an entity are listed: the reverse lookup on `DecisionReference` with `targetType: 'software-entity'` and `relation: 'governs'` (`apps/api/src/modules/delivery/delivery.decision-references.ts`). Name the function.
- Where a Brief's scope paths and an Execution's changed paths are available in those builders.

## Context

- `apps/api/src/modules/docs/docs.brief.ts`: `briefDocsRequirements` (line 37) predicts requirements from scope paths without touching the filesystem; `formatBriefDocs` (line 73) renders them under "Docs you must publish" with at most `BRIEF_DOCS_MAX_LINES` (20) lines; `scopeLiteralPrefix` (line 26) turns a scope glob into a path prefix.
- `ownerEntitiesForPaths` in `docs.requirements.repository.ts` (line 40) goes from paths to owning entities.
- `plans/progressive-documentation-standard/guidance/agent-text.md` §13: the block heading and its four line formats.

## Contracts

New file `apps/api/src/modules/docs/docs.known.ts`:

```ts
export const KNOWN_MAX_ENTITIES = 10
export const KNOWN_MAX_PAGES_PER_ENTITY = 8

export interface KnownEntity {
  entityId: string
  kind: SoftwareEntityKind
  name: string
  pages: Array<{ unitKey: string; kind: DocsUnitKind; status: string }>
  pageCount: number
  decisions: Array<{ id: string; displayId: string | null; title: string }>
  undecided: string[]             // at most 5 questions, each at most 200 characters
}
export interface KnownContext { entities: KnownEntity[]; truncated: boolean }

export async function knownForPaths(
  tenantId: string, projectId: string, paths: readonly string[]
): Promise<KnownContext>
export function formatKnown(known: KnownContext): string
```

`KnownContext` is added to the Brief context and Execution context schemas in `sdk/src/types.ts` as `known`, optional. Page bodies are never included.

## Steps

1. `knownForPaths`: find the owning entities of the paths (longest binding wins, as `ownerEntitiesForPaths` does); keep at most `KNOWN_MAX_ENTITIES`, most-owning first; set `truncated` when more exist. For each: its active unit pages (status and unit key, newest first, at most `KNOWN_MAX_PAGES_PER_ENTITY`, with the full count in `pageCount`); the accepted Decisions that govern it; and its undecided questions: for each `business-rule` page of the entity whose stored `status` field is `undefined`, the page's `rule` text, and each string of any page's `openQuestions` field.
2. `formatKnown`: the heading `What is known`, then for each entity the lines of `guidance/agent-text.md` §13 in the order given there. `{states}` is the status counts, for example `2 verified, 1 stale`. `{unitKeys}` lists pages that are neither stubs nor stale. Omit the "Governed by" line when there are no Decisions and the "Undecided here" line when there are no questions. With no owning entity at all, the block is the heading and the fourth line of §13.
3. Brief context: compute `known` from the Brief's scope paths (through `scopeLiteralPrefix`) and insert `formatKnown` into the Brief context markdown directly before the "Docs you must publish" section.
4. Execution context: compute `known` from the Execution's Brief scope paths when it has a Brief, otherwise from the Run's recorded changed paths; append `formatKnown` to its markdown.
5. Skip both when the Documentation module is not effective for the tenant (`software.softwareModuleEnabled`): no field, no block.
6. Export `knownForPaths` and `formatKnown` from `apps/api/src/modules/docs/index.ts`.

## Tests

- An entity with two verified pages, one stale page, one governing Decision and one undefined rule gives the three lines, with the verified unit keys after "Read:".
- Twelve owning entities give ten and `truncated: true`.
- Paths with no owner give the "Nothing is documented for these paths yet." line.
- The Brief context markdown contains "What is known" before "Docs you must publish".
- With the module off, the context has no `known` field and no heading.
- No page body text appears in the result: the test plants a unique string in a page section and asserts it is absent.

## Verification

```bash
pnpm --filter @876/projects-api exec vitest run src/modules/docs src/modules/delivery/delivery.context-service.test.ts
pnpm test:api:delivery-db
```

API types cannot be checked on this host; re-read your changes for `null` versus `undefined`, BigInt versus number and missing `await`.

## Report

`plans/progressive-documentation-standard/reports/13a-what-is-known-report.md`.
