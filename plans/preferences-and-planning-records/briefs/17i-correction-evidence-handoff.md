# Phase 17i: Correction evidence and the Cloud handoff

Size: M. Worker: Gemini (any agy account). Index: `briefs/17-reviews-findings-corrections.md`. Depends on 17h (accepted).

## Goal

Cloud can start its Fix Brief, Fix Report and reliability work from the shared data alone. This brief proves the shared contracts of D20 hold together, documents how Cloud reads them, and adds one SDK helper that composes the `CloudFixHandoff` view from existing resources. It adds no table, no storage of source code, no Cloud report type and no UI.

## Decisions that apply

- **D20**: explicit assignment through `Execution.taskId` and `RunTaskAttempt`; Reports classified by structure; evidence by reference; unknown stays unknown; Cloud owns code snapshots, `reportType: fix` and rendering.
- **D19**: nothing launches an agent when a review, finding or Correction is recorded.

## Context

- Existing reads from 17b to 17f: `sdk.reviews.list`, `sdk.reviews.findings.list`, `sdk.reviews.corrections.create`, `sdk.reviews.reports.work` (classifyReport), `sdk.reviews.quality`.
- Existing reads from other phases: `sdk.delivery.executions` and reports (`execution_report_get`), `sdk.delivery.attribution` (Phase 09: `RepositoryChange` with `executionId`, `baseRevision`, `headRevision`, changed paths), `sdk.delivery.briefs`.
- Names may differ: use the map in `research/17a-review-domain-map.md`.

## Scope

You may change only: `sdk/src/reviews-handoff.ts` (new) and its test, `sdk/package.json` and `sdk/public-exports.json` (only if the helper needs its own subpath; prefer exporting from `./reviews`), `docs/architecture/execution-reviews-cloud-handoff.md` (new), and tests under `apps/api/src/modules/reviews/` that cover the scenarios below.

## Steps

1. **Type** in `sdk/src/reviews-handoff.ts`:

```ts
export type CorrectionHandoff = {
  originalBriefId: string
  correctionTaskId: string
  sourceExecutionIds: string[]
  correctiveExecutionIds: string[]      // empty until a worker is bound
  findingIds: string[]
  sourceReportIds: string[]
  correctiveReportIds: string[]
  sourceRevision: string | null         // headRevision of the source Execution's change record, null when unknown
  baseRevision: string | null
  evidenceReferences: unknown[]         // the findings' evidence items, unchanged
  expectedBehavior: string              // from the Correction description
  correctionRequirements: string
  evidenceStatus: 'available' | 'partial' | 'unavailable'
}
```

2. **Helper** `getCorrectionHandoff(client, organizationId, correctionTaskId)`: reads the Correction task and its findings (`reviews.findings.list`), remediations, the source Executions' attribution records (`delivery.attribution`), and the Reports of the source and corrective Executions (classified with `reviews.reports.work`). `evidenceStatus` is `available` when every source Execution has a change record with a head revision and every finding has at least one evidence item, `partial` when some do, `unavailable` otherwise. Missing data is `null` or an empty list; nothing is guessed from Git, from the final accepted commit or from report headings.
3. **Document** `docs/architecture/execution-reviews-cloud-handoff.md` with these sections: purpose; the `CorrectionHandoff` shape; which SDK call supplies each field; what is **guaranteed** (ids, model identity, finding text, status history) and what is **optional** (revisions, line ranges, change records, related report); how a corrective Report is identified (`Execution.taskId` is a `correction` task, never the text); permissions (a reader needs read access to the project and its Executions, all reads go through the Projects API and tenant checks); what happens when original Git evidence is missing (`evidenceStatus`, null revisions, the accepted commit is not substituted); what stays in Cloud (code snapshots, Fix Brief rendering, `reportType: fix`, source storage, retention and secret scanning, analytics). Keep it under two pages.

## Tests to write

1. Two open Corrections on one Brief: `getCorrectionHandoff` for C1 returns only C1's findings, Executions and Reports.
2. An ordinary implementation Execution on the Brief appears in neither Execution list.
3. A Correction with three findings returns all three ids and evidence unchanged.
4. Source model Gemini, correcting model Sonnet: both identities remain available through the classified Reports, separately.
5. Source Report and corrective Report ids are different lists and never overlap.
6. A successful corrective Report leaves the finding status `addressed` or `open`; only a verification makes it `verified`.
7. Three failed corrective attempts keep three corrective Executions, three Reports and the same Correction id.
8. A finding imported with `file` evidence and a revision (17e path) returns it in `evidenceReferences`.
9. A source Execution with no change record gives `sourceRevision: null` and `evidenceStatus` `partial` or `unavailable`; no revision is invented.
10. Recording a review, finding and Correction calls no model and no delegation service (assert no import of the delegation modules from `reviews/**`).
11. The whole flow works with the Community provider set only (no hosted extension, no private package): run the tests with the local providers.

## Done when

- `pnpm --filter @876/projects exec vitest run src/reviews-handoff` passes. Observed.
- `pnpm --filter @876/projects-api exec vitest run src/modules/reviews` passes. Observed.
- The document exists and names a real SDK call for every field. Observed by reading it against the SDK.

## Not in this brief

Source-code snapshots, private storage, Fix Brief rendering, typed Fix Report presentation, reliability dashboards, Console, contribution or consent flows. These are the Cloud follow-up (documented in the handoff).

## Report

`plans/preferences-and-planning-records/reports/17i-correction-evidence-handoff-report.md`.
