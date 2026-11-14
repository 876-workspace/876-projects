---
brief: 09c-undecided
status: complete
result: The Undecided list and the Propose a decision action work end to end (API, SDK, Next route, page), following the orchestrator's Scope ruling.
worker:
  harness: agy
  account: default
  model: Claude Sonnet 5.5
  effort: medium
started: 2026-11-14T23:14:37Z
ended: 2026-11-14T23:20:00Z
attempt: 2
---

# Phase 9c report: Undecided

## Confirm first (done by me)

1. **Creating a Decision.** `decisions_create` is `planService.createDecision(organizationId, runId, body, {agentCaller, actorUserId})` in `apps/api/src/modules/delivery/delivery.plan-service.ts`, with the body of `createDecisionBodySchema` (`title`, `decisionMarkdown` required, `contextMarkdown`, `status`, `sourceRef`, `planId`, `phaseId`). A Plan- or phase-scoped Decision uses `phaseService.createScopedDecision(organizationId, {planId}|{phaseId}, body, options)`. References: `updateDecisionReferences(organizationId, decisionId, {add:[{targetType, targetId, relation}]}, {userId, executionId})` in `delivery.decision-references.ts`. **A Decision needs a `runId`, `planId` or `phaseId`** (`assertDecisionScope`), numbers are per Plan (or per Project when `planId` is null), and the decision inbox (`listProjectDecisions`) only lists Decisions linked to a Run, Plan or phase of the Project. Docs has no Plan or Run for a rule or open question. The brief does not name one. I asked and got no answer, so I did not invent one.
2. **Published unit fields.** Section `fields` of the active `DocsPage` (`unitKind`, `unitKey`, JSON read by `parseFieldsMarkdown`), same as `docs.known.ts`.
3. **Report questions.** `ExecutionReport` with `kind: 'documentation'`, `status: 'final'`, section `Questions for a person` (template `report-documentation`, key `questions`), read with `extractSections`.

## Outcome

Complete. `GET /projects/:projectRef/docs/undecided` lists items in the stated order; `POST /projects/:projectRef/docs/undecided/:itemId/propose` creates one proposed Decision (title and context from guidance section 7, `sourceRef` `docs-undecided:<id>`, `governs` reference to the entity) on the Run that last published the item's page, or the report's Run. A second call returns the existing Decision. An item with no Run is listed without the action and the API answers `projects/invalid-request` with `No Run to attach a decision to.`. The page shows `Propose a decision`, then the Decision link.

## Changes

| Path | Change |
| ---- | ------ |
| `apps/api/src/modules/docs/docs.undecided.ts` | New: list service, item id (sha256 of page or report id and question), `sourceRef` convention `docs-undecided:<id>` |
| `apps/api/src/modules/docs/docs.undecided.repository.ts` | New: bounded reads |
| `apps/api/src/modules/docs/docs.routes.ts`, `docs.controller.ts` | `GET /undecided` |
| `apps/api/src/modules/docs/__tests__/docs.undecided.test.ts` | New: order, proposed/accepted/rejected, cursor, unknown project |
| `sdk/src/types/docs-progressive.ts` | `undecidedItemSchema`, `docsUndecidedSchema`, types |
| `sdk/src/resources/docs.ts` | `docs.undecided` |
| `src/features/docs/components/docs-undecided{,-data}.tsx`, `docs-undecided.test.tsx` | New view, data, test |
| `src/app/(app)/projects/[projectId]/docs/undecided/page.tsx` | New page |
| `apps/api/src/modules/docs/docs.undecided.ts` (attempt 2) | `proposeDecision`; list refactored into `collect`; items carry `runId` |
| `apps/api/src/modules/docs/docs.undecided.repository.ts` (attempt 2) | `listLastPublishingRuns`; reports select their Run |
| `apps/api/src/modules/docs/docs.routes.ts`, `docs.controller.ts` (attempt 2) | `POST /undecided/:itemId/propose` (docs access plus `requireModules('delivery')`, as the Decision route), `proposeDecision` controller |
| `sdk/src/types/docs-progressive.ts`, `sdk/src/resources/docs.ts` (attempt 2) | `runId` on the item; `docsProposedDecisionSchema`; `docs.proposeDecision` |
| `src/app/api/projects/[projectId]/docs/undecided/[itemId]/propose/route.ts` + test | Web route, access `delivery` / `issues.edit` as Decision review |
| `src/features/docs/components/docs-undecided-action.tsx`, `docs-undecided.tsx`, test | `Propose a decision` action and Decision link |

## How it works now

`docs.routes.ts` → `docs.controller.ts#undecided` → `docs.undecided.ts#undecided`: reads unit pages and final documentation reports, builds items, orders them (undefined rules, open questions, report questions; newest first within each), then joins Decisions whose `sourceRef` is `docs-undecided:<id>`. Rejected Decisions are ignored. An item with a proposed Decision stays and carries `proposedDecisionId`. An item whose Decision is accepted is dropped. Start at `docs.undecided.ts`.

## Contracts added or changed

Attempt 2: `undecidedItemSchema.runId` (string or null, extra to the brief so the page knows whether to offer the action); `docsProposedDecisionSchema` (`object: 'projects.docs-proposed-decision'`, `decisionId`, `created`); `POST .../undecided/:itemId/propose` (201 created, 200 existing); SDK `docs.proposeDecision(org, project, itemId)`.

`undecidedItemSchema` (as in the brief), `docsUndecidedSchema` (`object: 'projects.docs-undecided'`, `items`, `hasMore`, `nextCursor`), `UndecidedItem`, `DocsUndecided`; `GET /docs/undecided?limit=&startingAfter=`; SDK `docs.undecided`.

## Decisions taken and deviations

- Step 1 says an item is dropped when a non-rejected Decision governs it, but step 5 says the row shows the Decision link after proposing. I kept proposed items (with the link) and dropped only accepted ones.
- Cursor is the last item id (list is built whole, bounded to 500 pages and 200 reports).
- Matching uses `sourceRef` (the brief says `proposedDecisionId` is recorded on the Decision); the `governs` reference is also added.
- Attempt 2: an item already accepted or unknown answers `projects/invalid-request` on propose. Permission is the Decision route's (`requireInternalKey` + `requireModules('delivery')`) and the web route uses `issues.edit` like Decision review; errors from `createDecision` pass through unchanged.
- `sourcePath` is the page's first `sourceReferences` entry; report questions have no entity, page or path.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `cd apps/api && pnpm exec vitest run src/modules/docs --maxWorkers=2` | 32 files passed, 4 skipped, 316 passed; docs.reconcile passed this time | observed |
| `cd sdk && pnpm exec vitest run` | 207 files, 1990 tests passed | observed |
| `pnpm exec vitest run src/features/docs --maxWorkers=1` | 23 files, 145 tests passed | observed |
| `pnpm exec vitest run "src/app/api/projects/[projectId]/docs/undecided"` | 2 passed | observed |
| `pnpm exec eslint` on changed undecided files | clean | observed |
| Types (web, API, SDK) | not checked on this host; re-read for null/undefined | not run |
| `pnpm test:api:delivery-db` (inbox listing with a real DB) | no DB test added; inbox listing relies on the Decision carrying a `runId` | not run |

## Out-of-scope edits

none

## Not done

- No link to the page from the Docs hub (09b added none either).
- No real-database test that the proposed Decision appears in the decision inbox; the service passes `runId`, which the inbox query accepts.

## Notes for the orchestrator

`docs.reconcile.test.ts` fails in the shared tree from the other worker's edits, not from this brief.
