---
size: medium
parent: 08-why-it-is-this-way
dependsOn:
  - 08b-phase-draft-walkthrough
scopePaths:
  - apps/api/src/modules/docs/docs.why.ts
  - apps/api/src/modules/docs/docs.routes.ts
  - apps/api/src/modules/docs/docs.controller.ts
  - apps/api/src/modules/docs/index.ts
  - apps/api/src/modules/docs/__tests__
  - sdk/src/types/docs-progressive.ts
  - sdk/src/resources/docs.ts
  - src/features/docs
  - src/features/software
forbiddenPaths:
  - apps/api/prisma
  - apps/api/src/modules/delivery
---

# Phase 8c: The "Why it is this way" panel

Size: M. Worker: Gemini Flash High. Parent: `08-why-it-is-this-way.md`. Depends on: 08b accepted.

## Goal

A page of a Software Entity shows why it is the way it is: the Decisions that govern it with their status, the background documents those Decisions cite, and the Runs that changed its source, newest first. Proven by the API and web tests below.

## Confirm first (orchestrator, before launch)

- The existing read that lists Decisions governing an entity (reverse lookup on `DecisionReference`, `apps/api/src/modules/delivery/delivery.decision-references.ts`) and how another module may call it (through `apps/api/src/modules/delivery/index.ts`). Name the exported function.
- The existing read that gives the Runs that changed an entity's sources. Candidates: the `recentRuns` of the entity detail (`apps/api/src/modules/software/software.service.ts` near line 568) and `apps/api/src/modules/projects/project-traces.service.ts`. Name the one to reuse. Do not add a second.
- Where an entity's page is rendered in the reader and where a side panel or an end section fits (`src/features/docs/components/docs-shell.tsx`).

## Context

- Labels, exactly: `plans/software-definitions-and-planning-defaults/guidance/docs.md` §6: `Why it is this way`, `Decisions`, `Background`, `Changed by`, `How it works now`, `No decision is linked to this page yet.`, `In another project`.
- A Decision's references with the relation `supports` and the target type `plan-document` are its background (08a).
- `.agents/rules/frontend/index.md`: the rows for components, data loading and UI copy.

## Decisions that apply

- **D13**: "The panel reads existing data: `DecisionReference`, `SoftwareEntityLink`, `RepositoryChange` with `executionId`… No automatic writing of pages from records."

## Contracts

```ts
// sdk/src/types/docs-progressive.ts
export const docsWhySchema = z.object({
  object: z.literal('projects.docs-why'),
  decisions: z.array(z.object({
    id: z.string(), displayId: z.string().nullable(), title: z.string(), status: decisionStatusSchema,
    supersededBy: z.object({ id: z.string(), displayId: z.string().nullable() }).nullable(),
    background: z.array(z.object({
      documentId: z.string(), label: z.string(), planId: z.string().nullable(),
    })),
  })),
  changedBy: z.array(z.object({
    runId: z.string(), title: z.string(), completedAt: z.number().int().nullable(),
    issueIdentifier: z.string().nullable(), hasWalkthrough: z.boolean(),
  })),
})
```

API: `GET /projects/:projectRef/docs/why?entity=`; at most 20 Decisions and 10 Runs. SDK: `docs.why(organizationId, projectRef, entity)`.

## Steps

1. `docs.why.ts`: Decisions that reference the entity, or one of its pages, with `governs`, newest first, each with its `supports` references to Plan documents as `background`. A superseded Decision is listed with `supersededBy` and after the Decisions in force. Runs come from the read named under "Confirm first"; `hasWalkthrough` is true when the Run's final implementation report has the section "How it works now".
2. Background labels follow 08a: a document of a Plan the caller cannot read has the redacted label and no `planId`.
3. Route, controller and SDK method.
4. Panel `Why it is this way` on every page that belongs to an entity, after the page's own content: `Decisions` (identifier, title and status, each a link; a superseded one shown struck through with a link to what replaced it); under each Decision its `Background` documents as links to the Plan's document; `Changed by` (Run title, date and Issue, each Run a link, with `How it works now` beside those that have it, linking to the report).
5. With no Decision, show `No decision is linked to this page yet.` With no Decision and no Run, show the panel with that line only.

## Tests

- API: an entity with one accepted Decision that supports one research document and one superseded Decision returns both in the stated order with the background on the first.
- API: a caller who cannot read the Plan gets the background with the redacted label and no `planId`.
- API: a Run whose report has the walkthrough has `hasWalkthrough: true`.
- Web: the panel renders the Decision, its background link and the Run; with no data it renders `No decision is linked to this page yet.`

## Verification

```bash
pnpm --filter @876/projects-api exec vitest run src/modules/docs
pnpm test:api:delivery-db
pnpm exec vitest run src/features/docs
```

## Report

`plans/software-definitions-and-planning-defaults/reports/08c-why-panel-report.md`.
