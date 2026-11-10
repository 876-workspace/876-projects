---
brief: 17e-review-import
status: complete
result: Plan import reads Orchestrator review sections into imported reviews, findings and corrections idempotently.
worker:
  harness: claude-code
  account: null
  model: claude-sonnet-5-5
  effort: low
started: 2026-11-10T02:30:00Z
ended: 2026-11-10T02:42:00Z
attempt: 1
---

# Phase 17e report: Plan import reads reviews, findings and corrections

## Outcome

Complete. A pure parser (`parseOrchestratorReviews`, already present as uncommitted work from an earlier attempt and verified here) attaches `reviews` to every parsed report. The importer has a second pass (step 10) that writes each review through the new `importExecutionReview` service entry point, with provenance `imported`, reviewer null and sourceRef `<folder>/<report path>#review-<attempt>`. Re-import is `unchanged`, changed text is `conflict`, reports without a known Execution stage their reviews, and findings with an unknown or ambiguous Source execution / Corrective attempt / Correction task are staged with a problem line.

## Changes

| Path | Change |
| ---- | ------ |
| sdk/src/planning-folder-review.ts, .test.ts, planning-folder.ts | Parser and `reviews` on `ParsedReport` (pre-existing from earlier attempt; tests pass) |
| apps/api/src/modules/reviews/reviews.service.ts | Extracted `persistReview` from `submitExecutionReview`; added `importExecutionReview` |
| apps/api/src/modules/reviews/reviews.service.test.ts | Tests for created/unchanged, open major downgrade, conflict |
| apps/api/src/modules/delivery/delivery.plan-import.ts | Stage reviews in report branches; step 10 `importReview` pass |
| apps/api/src/modules/delivery/delivery.plan-import-reviews.test.ts | New importer tests (01d report from disk, staging, optional lines, ambiguity) |

## Contracts added or changed

`importExecutionReview(organizationId, {execution, sourceRef, verdict, summary, findings[{...finding, status, remediationExecutionId}]})` returns `{action: created|unchanged|conflict, review, findings, problems}`. `PlanImportItem.kind` `review` already existed in the SDK schema. No createCorrection tasks are made for imported corrections.

## Decisions taken and deviations

- Review targets the report's own Execution regardless of the review attempt number.
- Finding status: verified correction creates open then addressed then verified (note "imported from report") via `updateFinding`; done gives addressed; planned or none gives open. Addressed uses the Corrective attempt Execution, else the reviewed Execution.
- Source execution is stored as a `note` evidence ("Source execution: <id>"); Verification as a note; Revision as `revision` evidence; Expected is appended to the description. The Execution row of a finding is always the reviewed Execution.
- Unknown and ambiguous references both produce a staged item and a problem line.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| pnpm --filter @876/projects exec vitest run src/planning-folder | 2 files, 12 passed | observed |
| pnpm --filter @876/projects-api exec vitest run src/modules/reviews src/modules/delivery/delivery.plan-import | 4 files, 61 passed | observed |
| eslint on changed files | clean | observed |
| tsc for api/sdk | types not checked on this host | not run |

## Out-of-scope edits

none

## Not done

The 17e parser test on the example input is the earlier attempt's; I did not re-audit every parser test case beyond the passing run.

## Notes for the orchestrator

Delivery imports `../reviews/index.js` and `../run-tasks/index.js` for the importer; reviews already imports delivery.repository, so watch for import cycles at runtime (tests load fine).

## Orchestrator review

Accepted (attempt 1). SDK 1768 and API delivery+reviews 817 passed (observed); importExecutionReview and persistReview read in full. Defects logged (non-atomic status application).
