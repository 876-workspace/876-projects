---
brief: 17k-escaped-defects-and-guidance-tracking
status: complete
result: Escaped defects can be recorded against an Execution and the quality query reports escape rate and a per-guidance-revision split.
worker:
  harness: claude-code
  account: default
  model: claude-sonnet-5-5
  effort: low
started: 2026-11-10T03:10:00Z
ended: 2026-11-10T03:20:00Z
attempt: 1
---

# Phase 17k report: Escaped defects and guidance-revision tracking

## Outcome

Complete. `recordEscapedDefect` creates one idempotent review with one escaped finding. Route, SDK method and MCP tool are in place. The quality query adds `escapedFindings`, `acceptedExecutions`, `escapeRate`, the `guidance` filter and `byGuidanceRevision`, plus the two notes.

## Changes

| Path | Change |
| ---- | ------ |
| apps/api/src/modules/reviews/reviews.escaped.ts (+ test) | new `recordEscapedDefect` |
| apps/api/src/modules/reviews/reviews.quality.ts (+ test) | escape fields, guidance split, notes; escaped-defect reviews excluded from the effective verdict |
| apps/api/src/modules/reviews/reviews.routes.ts, reviews.controller.ts | `POST /escaped-defects` |
| sdk/src/types/reviews.ts, sdk/src/resources/reviews.ts | `escapedDefectRecordSchema`, group fields, `guidance` query, `reviews.escaped.record` |
| mcp/src/review-tools.ts (+ test), tool-policy.ts, server.test.ts | tool `escaped_defect_record` (orchestrator write); tool count 212 to 213 |

## Contracts added or changed

`POST /v1/organizations/:org/escaped-defects` body `{issueId, executionId?, title, description, category?, severity?}`. `GET /reviews/quality?guidance=<slug>`. Group fields `escapedFindings`, `acceptedExecutions`, `escapeRate`, optional `byGuidanceRevision`. Tool `escaped_defect_record` (issue, execution, title, description).

## Decisions taken and deviations

- Reviews written by `recordEscapedDefect` (sourceRef prefix `escaped:`) are skipped when picking the effective verdict. Otherwise the new `changes_requested` review would turn an accepted Execution into a non-accepted one and break the escape rate.
- The Execution project lookup uses `listQualityExecutions` from the delivery index (no raw repository import). The Issue lookup uses `retrieve` from the issues index.
- Execution from another project returns `projects/invalid-request`; unknown Execution returns `projects/execution-not-found`.
- The notes: the escaped note is always present; the guidance note only with the `guidance` filter.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| api vitest run src/modules/reviews | 69 passed | observed |
| api vitest run module-boundaries.test.ts | 3 failed, only known violations (reviews repository import, delivery decision files); none from this brief | observed |
| api vitest run src/modules/delivery | 58 files passed, 776 tests | observed |
| mcp vitest run | 78 files, 744 passed | observed |
| mcp tsc --noEmit | no errors | observed |
| tsc for api, sdk, root | types not checked on this host | not run |

## Out-of-scope edits

apps/api/src/modules/delivery/delivery.quality-source.ts: added `snapshotGuidance` (parsed from `briefSnapshot.guidance`) to `QualityExecutionRow`, needed for the guidance split. Also tool-policy.ts in mcp (tool registration).

## Not done

none

## Notes for the orchestrator

The `review_quality` MCP tool accepts a `guidance` input passed straight to the SDK. Docs were not updated (not named in the brief).

## Orchestrator review

Accepted (attempt 1). recordEscapedDefect read in full; API reviews suite passes (observed). Defects logged (tenant-wide lookup, unscanned secrets, prefix hack).
