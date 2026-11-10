---
brief: 17c-corrections-and-remediation
status: complete
result: Added the correction taskClass to semantic work, implemented createCorrection, updateFinding, bindExecutionToCorrection and classifyReport with full remediation history, HTTP routes and SDK client methods.
worker:
  harness: agy
  account: agy3
  model: gemini-4-argon-high
  effort: high
started: 2026-11-10T00:38:03Z
ended: 2026-11-10T00:59:00Z
attempt: 1
---

# Phase 17c report: Corrections as typed RunTasks, remediation history and finding status

## Outcome

Complete. `'correction'` is now part of `TASK_CLASSES` and `SEMANTIC_TASK_CLASSES`, counting toward Issue progress, delivery projection, finalization readiness and run completion just like `'work'`. `reviews.service.ts` implements `createCorrection` (validating tenant-owned open findings, creating the `RunTask` via `run-tasks` `createTask` with `taskClass: 'correction'` and `origin: 'projects'`, and recording initial `attempted` remediations without invoking delegation), `updateFinding` (enforcing `open → addressed`, `addressed → verified`, `addressed → open` and `open | addressed → dismissed` transitions with transactional remediation history), `bindExecutionToCorrection` (idempotently setting `Execution.taskId`, recording a `RunTaskAttempt` via `writeTaskAttempt`, and appending `attempted` remediations for open or addressed findings of that Correction), and `classifyReport` (classifying reports structurally as `implementation`, `corrective` or `review` without reading `bodyMarkdown`). `listFindings` and `retrieveFinding` include ordered `remediations` on every finding, and the HTTP routes and SDK resource methods (`reviews.corrections.create`, `reviews.findings.update`, `reviews.reports.work`) are wired and tested.

## Changes

| Path                                                                                | Change                                                                                                                                                                                                                                                                                                                      |
| ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sdk/src/work-structure.ts`                                                         | Added `'correction'` to `TASK_CLASSES` and `SEMANTIC_TASK_CLASSES`.                                                                                                                                                                                                                                                         |
| `sdk/src/work-structure.test.ts`                                                    | Added assertions that `'correction'` is in `TASK_CLASSES`, `taskClassSchema`, and `SEMANTIC_TASK_CLASSES`.                                                                                                                                                                                                                  |
| `sdk/src/issue-delivery-projection.test.ts`                                         | Added assertion that `'correction'` tasks count toward semantic task progress in delivery projection.                                                                                                                                                                                                                       |
| `sdk/src/types/reviews.ts`                                                          | Added `remediations` to `reviewFindingSchema` and added schemas/types for `createCorrectionSchema`, `createCorrectionResultSchema`, `updateFindingSchema`, `bindExecutionToCorrectionSchema`, `bindExecutionToCorrectionResultSchema`, and `reportWorkClassificationSchema`.                                                |
| `sdk/src/types/reviews.test.ts`                                                     | Added unit tests for `createCorrectionSchema`, `updateFindingSchema`, and `reportWorkClassificationSchema`.                                                                                                                                                                                                                 |
| `sdk/src/resources/reviews.ts`                                                      | Added `reviews.findings.update`, `reviews.corrections.create`, and `reviews.reports.work`.                                                                                                                                                                                                                                  |
| `sdk/src/resources/reviews.test.ts`                                                 | Added unit tests for `findings.update`, `corrections.create`, and `reports.work`.                                                                                                                                                                                                                                           |
| `apps/api/src/modules/delivery/delivery.readiness-repository.ts`                    | Filtered task attempts with `isSemanticTaskClass(attempt.task.taskClass)`.                                                                                                                                                                                                                                                  |
| `apps/api/src/modules/delivery/delivery.finalization-repository.ts`                 | Filtered task attempts with `isSemanticTaskClass(task.task.taskClass)`.                                                                                                                                                                                                                                                     |
| `apps/api/src/modules/delivery/delivery.completion.ts`                              | Extended `RunCompletionState.taskAttempts` with optional `taskClass` and filtered unresolved tasks with `isSemanticTaskClass(task.taskClass)`.                                                                                                                                                                              |
| `apps/api/src/modules/delivery/__tests__/delivery.completion.test.ts`               | Added readiness assertions for pending and completed `'correction'` tasks.                                                                                                                                                                                                                                                  |
| `apps/api/src/modules/delivery/__tests__/delivery.issue-projection-service.test.ts` | Added projection assertion for `'correction'` task class.                                                                                                                                                                                                                                                                   |
| `apps/api/src/modules/reviews/reviews.repository.ts`                                | Included ordered `remediations` in `retrieveFinding` and `listFindings`; added `createRemediations`, `updateFindingWithRemediation`, `listFindingsForCorrection`, `bindExecutionToCorrectionTask` (reusing `writeTaskAttempt`), and `retrieveReportForClassification` (selecting structural fields without `bodyMarkdown`). |
| `apps/api/src/modules/reviews/reviews.repository.test.ts`                           | Updated repository tests for `remediations` inclusion and added tests for `updateFindingWithRemediation` and `retrieveReportForClassification`.                                                                                                                                                                             |
| `apps/api/src/modules/reviews/reviews.service.ts`                                   | Implemented `serializeFindingRemediation`, `createCorrection`, `updateFinding`, `bindExecutionToCorrection`, and `classifyReport`; included `remediations` on serialized findings.                                                                                                                                          |
| `apps/api/src/modules/reviews/reviews.service.test.ts`                              | Added all 17c unit tests covering corrections, status transitions, remediation history, direct finding links, delegation non-invocation, execution binding, multi-attempt history, and report classification.                                                                                                               |
| `apps/api/src/modules/reviews/reviews.controller.ts`                                | Added `updateFinding`, `createCorrection`, and `classifyReport` handlers.                                                                                                                                                                                                                                                   |
| `apps/api/src/modules/reviews/reviews.routes.ts`                                    | Mounted `PATCH /review-findings/:id`, `POST /corrections`, and `GET /reports/:reportId/work`.                                                                                                                                                                                                                               |

## Contracts added or changed

- `TASK_CLASSES` and `SEMANTIC_TASK_CLASSES` in `@876/projects/work-structure`: added `'correction'`.
- `ReviewFinding` in `@876/projects/reviews`: added `remediations: FindingRemediation[]` (default `[]`).
- `CreateCorrectionInput`, `CreateCorrectionResult`, `UpdateFindingInput`, `BindExecutionToCorrectionInput`, `BindExecutionToCorrectionResult`, `ReportWorkClassification` in `@876/projects/reviews`.
- HTTP endpoints under `/v1/organizations/:organizationId`:
  - `POST /corrections`
  - `PATCH /review-findings/:id`
  - `GET /reports/:reportId/work`
- SDK methods on `client.reviews`:
  - `reviews.corrections.create(org, input, options)`
  - `reviews.findings.update(org, id, input, options)`
  - `reviews.reports.work(org, reportId, options)`

## Decisions taken and deviations

None.

## Verification

| Command                                                                                                                                                                                                   | Result                                             | Observed / not run / could not run here |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | --------------------------------------- |
| `pnpm --filter @876/projects exec vitest run src/work-structure src/issue-delivery-projection src/types/reviews src/resources/reviews`                                                                    | 4 test files passed (65 tests)                     | Observed                                |
| `pnpm --filter @876/projects-api exec vitest run src/modules/reviews src/modules/delivery/__tests__/delivery.completion.test.ts src/modules/delivery/__tests__/delivery.issue-projection-service.test.ts` | 4 test files passed (89 tests)                     | Observed                                |
| `pnpm exec prettier --write <changed files>`                                                                                                                                                              | All 18 touched files formatted cleanly             | Observed                                |
| `pnpm exec eslint <changed files>`                                                                                                                                                                        | Exited 0 with no warnings or errors                | Observed                                |
| `tsc --noEmit` (`sdk`, `apps/api`)                                                                                                                                                                        | Types not checked on this host per shared rules §4 | Not run (host memory limits)            |

## Out-of-scope edits

None.

## Not done

None.

## Notes for the orchestrator

- `bindExecutionToCorrection(organizationId, actor, { executionId, correctionTaskId })` is exported from `apps/api/src/modules/reviews/reviews.service.ts` (and re-exported by `apps/api/src/modules/reviews/index.ts`) ready for `17d` (`handleBriefContext` / `joinBriefAttempt`).
- `listFindingsForCorrection(tenantId, correctionTaskId)` in `apps/api/src/modules/reviews/reviews.repository.ts` returns the findings associated with a Correction along with their ordered `remediations`.

## Orchestrator review

Accepted (attempt 1) with deferred defects logged in reviews/defects.md (non-atomic correction create, unverified ids in updateFinding, runId fallback in bind). Diff of createCorrection, updateFinding and bindExecutionToCorrection read in full.
