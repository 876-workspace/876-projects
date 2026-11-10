# Phase 10a: Decision changes mark linked docs stale; doc mentions become links

Size: S. Worker: Gemini (agy2). Index: `briefs/10-decisions-docs-software.md`. Depends on Phase 04 (accepted).

## Goal

Changing a Decision's meaning marks the doc sections that document it as possibly stale. `[[decision:…]]` mentions in published doc sections are kept as `documents` links. Proven by the API tests below.

## Context

- `DocsSection.possiblyStale Boolean` (`apps/api/prisma/schema/docs.prisma` ~259). `DocsSection` has `pageId`, `key` and `bodyMarkdown`. `DocsPage` has `projectId`, `title` and `entityId`. Existing stale marking: `apps/api/src/modules/docs/docs.resolver.repository.ts` ~69. Publishing a revision clears the flag (`docs.revisions.repository.ts` ~417, `possiblyStale: false`).
- Decision updates: `updateDecision` in `apps/api/src/modules/delivery/delivery.plan-service.ts` (after 04b, it knows when a revision is written and when status becomes `superseded` or `rejected`).
- References: `listDecisionReferences(tenantId, decisionId)` (04c). Doc targets are `targetType: 'doc'`, `targetId` = page id, and optional `targetBlockId` = section key.
- Mention sync: `syncDecisionMentions(tenantId, { targetType, targetId, projectId, planId, markdown }, actor)` in `delivery.decision-references.ts` (04c) uses relation `governs`. Add a `relation` option (default `governs`) so docs can use `documents`. Also widen its `targetType` type to include `'doc'`.
- Publishing doc revisions: `publishRevision(...)` in `apps/api/src/modules/docs/docs.revisions.repository.ts` ~159. Read it, and find the service that calls it (`grep -rn "publishRevision(" apps/api/src/modules/docs`). Its sections have `bodyMarkdown`.

## Scope

You may change only: `apps/api/src/modules/delivery/delivery.decision-references.ts` (relation option and the new function), `delivery.plan-service.ts` (one call in `updateDecision`), the docs service that publishes revisions (one call after publish), `apps/api/src/modules/docs/docs.revisions.repository.ts` (only if a page's `projectId` is not otherwise available), and tests.

## Steps

1. In `syncDecisionMentions`: add an optional `relation?: 'governs' | 'documents'` (default `governs`), and allow `targetType: 'doc'`. The "delete parsed references no longer mentioned" step must only touch references with the same relation.
2. Add `markDecisionDocsStale(tenantId: string, decisionId: string): Promise<number>` to `delivery.decision-references.ts`:
   - load references with `targetType: 'doc'`;
   - for each, `prisma.docsSection.updateMany({ where: { tenantId, pageId: ref.targetId, ...(ref.targetBlockId ? { key: ref.targetBlockId } : {}) }, data: { possiblyStale: true } })`;
   - return the total count;
   - never throw: log and return 0.
3. In `updateDecision`, after a successful update, call `markDecisionDocsStale` when status changed to `superseded` or `rejected`, or a revision was written.
4. After a doc revision is published, call `syncDecisionMentions(tenantId, { targetType: 'doc', targetId: pageId, projectId, planId: null, markdown: <all published section bodies joined with \n\n>, relation: 'documents' }, actor)`. Mentions without a plan key then resolve against project-scoped numbering, so writers should use `[[decision:PLAN-KEY/D08]]` in docs.
5. The publish path keeps clearing `possiblyStale` on the published sections. Do not change that behaviour.

## Tests to write

1. Superseding a Decision linked to page P (no block) sets `possiblyStale` on every section of P. Linked with block `api` → only section `api`.
2. A text revision of an accepted Decision marks the linked sections. A status-only change from `proposed` to `accepted` does not.
3. Publishing a doc revision whose body mentions `[[decision:PLANKEY/D01]]` creates one `documents` reference with provenance `parsed`. A later publish without the mention removes it and keeps `governs` references.
4. `markDecisionDocsStale` swallows a repository error and returns 0.

## Done when

- `pnpm --filter @876/projects-api exec vitest run <touched decision-references, plan-service and docs tests>` passes. Observed.

## Not in this brief

`docs_check` output and software entity reads (10b). UI (Phase 12).

## Report

`plans/preferences-and-planning-records/reports/10a-decision-doc-staleness-report.md`.
