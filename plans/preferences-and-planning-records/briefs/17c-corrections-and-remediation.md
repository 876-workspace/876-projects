# Phase 17c: Corrections as typed RunTasks, remediation history and finding status

Size: M. Worker: Gemini (any agy account). Index: `briefs/17-reviews-findings-corrections.md`. Depends on 17b (accepted).

## Goal

A Correction is a `RunTask` with `taskClass: 'correction'` that addresses findings. Findings move `open → addressed → verified` or `open → dismissed`, with every attempt kept in `FindingRemediation`. A correction task never counts as ordinary work progress by accident.

## Decisions that apply

- **D19**: a Correction is a typed RunTask, not a table, Phase or Brief; one Correction can address many findings and one finding can have many remediations; a completed Correction does not verify its findings; a trivial fix links the finding directly to the corrective Execution and Verification with no task.
- **D16**: corrections inside the original scope are new Execution attempts on the same Brief.

## Context

- `TASK_CLASSES` and `taskClassSchema` in `sdk/src/work-structure.ts` (`work`, `verification`, `integration`, `system`); `SEMANTIC_TASK_CLASSES` lists classes that count toward Issue progress. Places that filter on `taskClass`: `apps/api/src/modules/delivery/delivery.finalization-repository.ts` ~262, `delivery.readiness-repository.ts` ~64, `delivery.repository.ts` ~491, `delivery.recovery-repository.ts` ~78 (raw SQL `COALESCE(t.task_class,'work') <> 'system'`), `delivery.issue-projection-service.ts` ~86, `sdk/src/issue-delivery-projection.ts`, `sdk/src/work-lints.ts`. 17a §1 lists them all; use that list.
- Review storage from 17b: `apps/api/src/modules/reviews/` (`reviews.repository.ts`, `reviews.service.ts`), `FindingRemediation`.
- Run task creation: find the service that creates `RunTask` rows (`grep -rn "runTask.create" apps/api/src`) and reuse it. Do not write a second creator.
- Error text: `guidance/reviews.md` §Errors.

## Scope

You may change only: `sdk/src/work-structure.ts` and its test, the files from 17a §1 that need a one-line class decision, `apps/api/src/modules/reviews/**`, `sdk/src/types/reviews.ts`, `sdk/src/resources/reviews.ts`, `apps/api/src/http/errors.ts` (already has the codes; add nothing new), and tests.

## Steps

1. Add `'correction'` to `TASK_CLASSES`. Decide per place from 17a §1: a correction counts toward Issue progress like `work` (add it to `SEMANTIC_TASK_CLASSES`), is not `system`, and is treated like `work` by readiness, finalization and recovery. Where code compares against the literal `'work'`, extend the comparison; do not add a parallel path. Add a test in `sdk/src/work-structure.test.ts` that `'correction'` is a valid class and is in `SEMANTIC_TASK_CLASSES`.
2. Reviews service `createCorrection(organizationId, actor, { issueId, planId?, title, description, findingIds: string[], assignedExecutionId? })`: validate every finding belongs to the tenant and is `open`; create the task through the existing `RunTask` creator with `taskClass: 'correction'`, `origin: 'projects'`; insert one `FindingRemediation` per finding with `outcome: 'attempted'` and `correctionTaskId`. Creating a correction never calls `delegate` (test below).
3. `updateFinding(organizationId, actor, findingId, body)` with `body = { status, note?, executionId?, verificationId?, correctionTaskId? }` enforcing:
   - `open → addressed`: requires `executionId` or `correctionTaskId`; appends a remediation with outcome `addressed`;
   - `addressed → verified`: requires `verificationId` or a non-empty `note` (`projects/finding-verification-required`); appends a remediation with outcome `verified`;
   - `addressed → open` (fix did not hold): appends outcome `unsuccessful`;
   - `open | addressed → dismissed`: requires a non-empty `note`; the reviewer may be the same actor;
   - every other move → `projects/finding-invalid-transition` with `{from}` and `{to}` filled.
   Each move updates `status` and `updatedAt` in one transaction with its remediation row.
4. A direct link without a task: `updateFinding` with `executionId` and no `correctionTaskId` is valid.
5. Routes: `POST /corrections` and `PATCH /review-findings/:id`. SDK resource: `reviews.corrections.create`, `reviews.findings.update`.
6. Derived view: `listFindings` returns each finding with its remediations (ordered by `createdAt`) so UI and MCP read history without a second call.

## Tests to write

1. One correction addressing F1 and F2 creates one task with class `correction` and two remediations.
2. `open → verified` is rejected; `open → addressed → verified` succeeds; the findings keep three remediation rows in order.
3. `addressed → open` records `unsuccessful`; a second `addressed` follows; history has both.
4. Dismiss without a note is rejected; with a note succeeds.
5. Verified with neither verification nor note → `projects/finding-verification-required`.
6. Completing the correction task (status `completed`) leaves findings `open`.
7. A `correction` task is counted as work by readiness and projection (one assertion in each existing test file you touched).
8. Creating a correction does not call the delegation service (spy or import test, as in 17b).

## Done when

- `pnpm --filter @876/projects-api exec vitest run src/modules/reviews src/modules/delivery` (only the touched test files) passes. Observed.
- `pnpm --filter @876/projects exec vitest run src/work-structure src/issue-delivery-projection` passes. Observed.

## Not in this brief

MCP tools and brief context (17d). Importer (17e). Queries (17f).

## Report

`plans/preferences-and-planning-records/reports/17c-corrections-and-remediation-report.md`.
