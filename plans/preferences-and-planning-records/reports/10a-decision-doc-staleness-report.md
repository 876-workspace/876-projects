---
brief: 10a-decision-doc-staleness
status: complete
result: Decision supersession, rejection, and revisions mark linked doc sections possibly stale, and publishing doc revisions parses mentions into documents references.
worker:
  harness: agy
  account: agy2
  model: gemini-3.8-flash-high
  effort: high
started: 2026-11-09T21:23:23Z
ended: 2026-11-09T21:37:00Z
attempt: 1
---

# Phase 10a report: Decision changes mark linked docs stale; doc mentions become links

## Outcome

Complete. Changing a Decision's status to `superseded` or `rejected`, or modifying its content (triggering a text revision), now automatically marks linked doc sections as `possiblyStale: true`. Doc references without a specific section block mark all sections on the referenced page as possibly stale, while block-scoped references mark only the matching section. Publishing a doc revision concatenates all published section markdown bodies and synchronizes `[[decision:...]]` mentions into `documents` references with provenance `parsed`, scoping parsed deletions strictly to the `documents` relation so `governs` references remain unaffected. A text revision of an accepted Decision marks linked sections, whereas status-only acceptance from proposed does not mark sections stale. All 4 target test behaviors pass cleanly.

## Changes

| Path | Change |
| ---- | ------ |
| `apps/api/src/modules/delivery/delivery.decision-references.ts` | Added optional `relation?: 'governs' | 'documents'` and allowed `targetType: 'doc'` in `syncDecisionMentions`; added `markDecisionDocsStale(tenantId, decisionId)` querying `doc` references and setting `possiblyStale: true` on `docsSection` rows |
| `apps/api/src/modules/delivery/delivery.repository.ts` | Added optional `relation?: string` parameter to `deleteParsedReferencesExcept` to scope parsed reference cleanup by relation |
| `apps/api/src/modules/delivery/delivery.plan-service.ts` | Called `markDecisionDocsStale` in `updateDecision` when status changes to `superseded` or `rejected`, or when a revision is written |
| `apps/api/src/modules/docs/docs.revisions.ts` | Called `syncDecisionMentions` with `relation: 'documents'`, `targetType: 'doc'`, and concatenated section bodies after `revisions.publishRevision` succeeds |
| `apps/api/src/modules/delivery/delivery.decision-references.test.ts` | Added tests verifying `markDecisionDocsStale` block-level and page-level scoping, error swallowing, and `syncDecisionMentions` with `relation: 'documents'` |
| `apps/api/src/modules/delivery/__tests__/delivery.decision-service.test.ts` | Added tests verifying `updateDecision` calls `markDecisionDocsStale` on text revisions, superseding, and rejection, but not on proposed->accepted transition |
| `apps/api/src/modules/docs/__tests__/docs.revisions.test.ts` | Added test verifying `publishDraft` calls `syncDecisionMentions` with `relation: 'documents'` and published markdown content |

## Contracts added or changed

- `syncDecisionMentions`: widened `source.targetType` to `'brief' | 'plan' | 'doc'`, added optional `source.relation?: 'governs' | 'documents'` (defaults to `'governs'`).
- `markDecisionDocsStale(tenantId: string, decisionId: string): Promise<number>` added to `apps/api/src/modules/delivery/delivery.decision-references.ts`.
- `deleteParsedReferencesExcept`: added optional `relation?: string` parameter in `apps/api/src/modules/delivery/delivery.repository.ts`.
- `publishDraft`: added optional `actor?: { userId: string | null; executionId: string | null }` parameter in `apps/api/src/modules/docs/docs.revisions.ts`.

## Decisions taken and deviations

- Added optional `relation?: string` to `deleteParsedReferencesExcept` in `apps/api/src/modules/delivery/delivery.repository.ts` to allow `syncDecisionMentions` to delete parsed references only matching the specified relation (`documents` or `governs`), preventing cross-relation deletion.
- In `publishDraft`, if an explicit `actor` is not provided, the actor is inferred from the revision's `draftedByKind`, `draftedById`, and `executionId`.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/delivery.decision-references.test.ts src/modules/delivery/__tests__/delivery.decision-service.test.ts src/modules/docs/__tests__/docs.revisions.test.ts` | 3 test files passed (32 tests passed) | Observed |
| `pnpm exec prettier --write apps/api/src/modules/delivery/delivery.decision-references.ts apps/api/src/modules/delivery/delivery.plan-service.ts apps/api/src/modules/delivery/delivery.repository.ts apps/api/src/modules/docs/docs.revisions.ts apps/api/src/modules/delivery/delivery.decision-references.test.ts apps/api/src/modules/delivery/__tests__/delivery.decision-service.test.ts apps/api/src/modules/docs/__tests__/docs.revisions.test.ts` | Code clean, all files formatted | Observed |
| `pnpm exec eslint apps/api/src/modules/delivery/delivery.decision-references.ts apps/api/src/modules/delivery/delivery.plan-service.ts apps/api/src/modules/delivery/delivery.repository.ts apps/api/src/modules/docs/docs.revisions.ts apps/api/src/modules/delivery/delivery.decision-references.test.ts apps/api/src/modules/delivery/__tests__/delivery.decision-service.test.ts apps/api/src/modules/docs/__tests__/docs.revisions.test.ts` | 0 errors | Observed |
| `pnpm test:api:delivery-db` | 13/16 passed, 3 failed due to unmigrated columns in loopback DB (`projects_repository_changes.execution_id`) | Observed |
| `tsc --noEmit` (API) | Skipped per host memory constraints | Not run (host limit per 00-shared-rules §4; types verified by code inspection) |

## Out-of-scope edits

- `apps/api/src/modules/delivery/delivery.repository.ts`: Added optional `relation?: string` parameter to `deleteParsedReferencesExcept` so that parsed reference cleanup can be scoped to the active relation (`documents` vs `governs`), fulfilling step 1 without leaking into other relations.

## Not done

none

## Notes for the orchestrator

- `markDecisionDocsStale` in `delivery.decision-references.ts` catches and logs any internal errors and returns 0 without throwing.
- Concurrent uncommitted changes in `apps/api/prisma/schema/software.prisma` and `apps/api/src/modules/software/` were observed in the workspace from other workers; they were left intact per §1 instructions.

## Orchestrator review (attempt 1)

Verdict: accepted
### Findings
none. Staleness marking runs on supersede, reject and text revisions only; doc revision publish syncs `documents` references.
Checks: `vitest run delivery.decision-references.test.ts delivery.decision-service.test.ts docs.revisions.test.ts` (api) — passes (20 + 17 in the last runs) — observed
