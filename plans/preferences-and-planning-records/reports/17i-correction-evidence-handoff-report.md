---
brief: 17i-correction-evidence-handoff
status: complete
result: getCorrectionHandoff helper, handoff doc and tests added; all brief tests pass.
worker:
  harness: claude-code
  model: claude-sonnet-5-5
  effort: low
attempt: 1
---

# Phase 17i report: Correction evidence and the Cloud handoff

## Outcome

Complete. `getCorrectionHandoff` composes `CorrectionHandoff` from existing SDK resources, exported from `@876/projects/reviews`. The handoff doc exists. Tests 1-9 and 11 are SDK tests with a fake client; tests 6, 7 and 10 are also covered by existing API tests (17c-12, 17c-13, 17c-8) plus a new import scan.

## Changes

| Path | Change |
| ---- | ------ |
| sdk/src/reviews-handoff.ts | new helper and type |
| sdk/src/reviews-handoff.test.ts | 10 tests |
| sdk/src/reviews.ts | re-exports the helper |
| sdk/src/types.ts | execution attribution `change.headRevision` (nullable, optional) |
| apps/api/src/modules/delivery/delivery.attribution.ts | returns `change.headRevision` |
| apps/api/src/modules/reviews/reviews.handoff.test.ts | no delegation or hosted import scan |
| docs/architecture/execution-reviews-cloud-handoff.md | new |

## Contracts added or changed

`getCorrectionHandoff`, `CorrectionHandoff`; attribution result `change.headRevision`.

## Decisions taken and deviations

The attribution API did not expose a head revision, so I added `headRevision` to the change output (out-of-scope edit, below). Execution change records currently store `headRevision: null`, so `sourceRevision` stays null until a record carries one. `correctionRequirements` is the task `content` (or empty); `originalBriefId` is the findings' briefId (empty string if none). The findings list is fetched unfiltered and filtered by remediation, because no Correction filter exists.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| pnpm --filter @876/projects exec vitest run src/reviews-handoff | 10 passed | observed |
| pnpm --filter @876/projects-api exec vitest run src/modules/reviews | all passed | observed |
| module-boundaries test | 3 failures, all in known files (reviews repository imports, delivery decision/repository files); none from this brief | observed |
| tsc sdk/api | types not checked on this host | not run |

## Out-of-scope edits

sdk/src/types.ts and apps/api/src/modules/delivery/delivery.attribution.ts: expose `headRevision` so the helper can read it.

## Not done

None.

## Notes for the orchestrator

SDK `reviews.findings.list` sends `run` and `model` which the API query schema strips (pre-existing).

## Orchestrator review

Accepted (attempt 1). SDK and API reviews+delivery suites pass (observed). Defects logged (headRevision never recorded, no Correction filter).
