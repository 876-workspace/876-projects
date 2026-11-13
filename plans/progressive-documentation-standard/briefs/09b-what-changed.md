---
size: medium
parent: 09-views
dependsOn:
  - 09a-system-map
scopePaths:
  - apps/api/src/modules/docs/docs.changes.ts
  - apps/api/src/modules/docs/docs.routes.ts
  - apps/api/src/modules/docs/docs.controller.ts
  - apps/api/src/modules/docs/index.ts
  - apps/api/src/modules/docs/__tests__
  - sdk/src/types/docs-progressive.ts
  - sdk/src/resources/docs.ts
  - src/features/docs
  - src/app/(app)/projects/[projectId]/docs
forbiddenPaths:
  - apps/api/prisma
---

# Phase 9b: What changed

Size: M. Worker: Gemini Flash High. Parent: `09-views.md`. Depends on: 09a accepted; definitions plan Phases 5 and 8 merged.

## Goal

For one Application, a person reads what each completed Run changed: its outcome, how the result works in plain words, the pages it created or changed and the Decisions it recorded, newest first. Proven by the API and web tests below.

## Confirm first (orchestrator, before launch)

- The service function behind `change_tour_get` (`mcp/src/software-tools.ts` line 399 calls it): its name, its input and its result. This brief reuses it for each Run. If it issues several queries per Run, record that; the view is paged at ten Runs to bound it.
- How to find the completed Runs that changed an Application's sources: `RepositoryChange` rows carry `runId` and changed paths, and `ownerEntitiesForPaths` gives the owning entities. Name the existing query that joins them, if one exists (`apps/api/src/modules/projects/project-traces.service.ts` is a candidate).
- How a report's "How it works now" section is extracted (`extractSections` in `sdk/src/guidance/contracts.ts`, line 1001, and what the definitions plan's Phase 8 added to `phase_docs_draft`).

## Context

- An implementation report has the sections `outcome` and, since the definitions plan's Phase 5, `walkthrough` ("How it works now").
- Pages changed by a Run: `DocsPageLink` rows and page revisions created by the Run's Executions.
- Labels: `guidance/agent-text.md` §6: `What changed`, `How it works now`.

## Contracts

```ts
// sdk/src/types/docs-progressive.ts
export const docsChangeEntrySchema = z.object({
  runId: z.string(), runTitle: z.string(), issueIdentifier: z.string().nullable(),
  completedAt: z.number().int(),
  outcome: z.string().nullable(),          // first 600 characters of the report's Outcome section
  howItWorks: z.string().nullable(),       // the report's "How it works now" section, at most 4000 characters
  pages: z.array(z.object({ unitKey: z.string(), title: z.string(), change: z.enum(['created', 'updated']) })),
  decisions: z.array(z.object({ id: z.string(), displayId: z.string().nullable(), title: z.string() })),
})
export const docsChangesSchema = z.object({
  object: z.literal('projects.docs-changes'),
  entries: z.array(docsChangeEntrySchema), hasMore: z.boolean(), nextCursor: z.string().nullable(),
})
```

API: `GET /projects/:projectRef/docs/changes?entity=&limit=&startingAfter=`; `limit` at most 10. `entity` is an Application entity; omitted means the whole Project. SDK: `docs.changes(...)`.

## Steps

1. `docs.changes.ts`: find completed (succeeded) Runs whose recorded changed paths are owned by the entity or its descendants, newest first. For each, take the outcome and "How it works now" from its final implementation report (the Run's own report first, otherwise the latest worker report), the pages its Executions created or updated, and the Decisions created during the Run. Reuse the Change Tour function for whatever it already assembles.
2. A Run with no report still appears, with `outcome` and `howItWorks` null.
3. Route, controller, SDK method.
4. Page `What changed` under the Project's Docs, with an Application filter. Each entry shows the date, the Run title linked to the Run, the outcome, the text under the heading `How it works now`, the pages as links, and the Decisions as links.
5. No text is generated at view time. Everything shown was written by a worker or recorded by 876.

## Tests

- API: two completed Runs touching an Application's paths are returned newest first, each with its pages; a Run that touched only another Application is absent when `entity` is given.
- API: a report with a "How it works now" section gives `howItWorks`; a report without one gives null.
- API: a failed or cancelled Run is absent.
- Web: an entry renders the outcome, the heading `How it works now` and the page links.

## Verification

```bash
pnpm --filter @876/projects-api exec vitest run src/modules/docs
pnpm test:api:delivery-db
pnpm exec vitest run src/features/docs
```

## Report

`plans/progressive-documentation-standard/reports/09b-what-changed-report.md`.
