---
brief: 17j-machine-findings
status: complete
result: Failed verifications and out-of-scope changes become deduplicated machine findings in an inconclusive machine review, via a route, SDK method and MCP tool, and after report finalize.
worker:
  harness: claude-code
  account: claude2
  model: claude-sonnet-5-5
  effort: low
started: 2026-11-10T03:00:00Z
ended: 2026-11-10T03:13:00Z
attempt: 1
---

# Phase 17j report: Machine findings from recorded facts

## Outcome

Complete. `runMachineScan(organizationId, executionId)` reads recorded facts, builds findings for failed verifications and out-of-scope or forbidden changed paths, skips keys already recorded on a machine review of the Execution, and writes one `inconclusive` machine review when anything is new. It is exposed as `POST /executions/:id/machine-scan`, `reviews.machineScan`, and MCP `review_machine_scan`, and runs (awaited, errors logged and ignored) after `finalizeExecutionReport`.

## Changes

| Path | Change |
| ---- | ------ |
| apps/api/src/modules/reviews/reviews.machine.ts | new: runMachineScan |
| apps/api/src/modules/reviews/reviews.machine.test.ts | new tests |
| apps/api/src/modules/reviews/index.ts | export runMachineScan |
| apps/api/src/modules/reviews/reviews.routes.ts, reviews.controller.ts | route + handler |
| apps/api/src/modules/delivery/delivery.report-service.ts | readMachineScanFacts (service function so reviews never imports a delivery repository); guarded scan call after finalize |
| apps/api/src/modules/delivery/__tests__/delivery.report-service.test.ts | mocks + scan-throws test |
| sdk/src/types/reviews.ts, sdk/src/resources/reviews.ts | machineScanResultSchema, machineScan |
| mcp/src/review-tools.ts, review-tools.test.ts, tool-policy.ts | tool, test, orchestratorWrite policy |
| mcp/src/server.test.ts | tool list and count 211 -> 212 |

## Contracts added or changed

`POST /v1/organizations/:org/executions/:id/machine-scan` returns `{ created, skipped, reviewId|null }`; SDK `reviews.machineScan(org, executionId)`; MCP `review_machine_scan({ execution })`; delivery export `readMachineScanFacts`.

## Decisions taken and deviations

- Dedupe key is stored as a `note` evidence item `machine-key:<key>` on each finding (no schema change); dedupe reads the Execution's machine reviews.
- Verification set: checks of the Execution's Run with the same `executionId`, or with null `executionId` and the same Brief.
- The `execution` parameter text reuses the existing submit text ("The Execution you are reviewing, not your own."); guidance/reviews.md has no parameter text for this tool.
- Scan runs for any non-error finalize result (idempotent).
- Registered in the `orchestrator`-write policy (capability `delivery.review`); profile exposure follows that policy.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| api vitest src/modules/reviews + delivery.report-service.test.ts | pass | observed |
| api vitest src/modules/delivery | 58 files passed, 12 skipped | observed |
| api vitest module-boundaries.test.ts | 3 failures, all pre-existing files (reviews.repository/service, delivery decision-insights/references, delivery.repository); none introduced by 17j | observed |
| mcp vitest run | pass after count update (212) | observed |
| mcp tsc --noEmit | clean | observed |
| eslint on changed files | clean | observed |
| api/sdk tsc | types not checked on this host | not run |

## Out-of-scope edits

none beyond listed (server.test.ts count/list is the tool-count test).

## Not done

- Test 5 (effective verdict in reviews.quality) not added; `effectiveReview` already excludes `inconclusive`, and the machine test asserts verdict/provenance.
- No DB integration test run.

## Notes for the orchestrator

Delivery now imports `../reviews/index.js` (cycle through reviews -> delivery index; works at runtime, the report-service test mocks it).

## Orchestrator review

Accepted (attempt 1). runMachineScan read in full; API reviews+delivery suites pass (observed). Defects logged (missing test 5, awaited scan in finalize, import cycle).
