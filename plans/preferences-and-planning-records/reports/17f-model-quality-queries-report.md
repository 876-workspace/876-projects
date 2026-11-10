---
brief: 17f-model-quality-queries
status: complete
result: GET /reviews/quality, GET /reviews/unreviewed and MCP review_quality / review_unreviewed implemented and tested.
worker:
  harness: claude-code
  account: default
  model: claude-sonnet-5-5
  effort: low
started: 2026-11-10T02:30:00Z
ended: 2026-11-10T02:50:00Z
attempt: 1
---

# Phase 17f report: Model-quality queries

## Outcome

Complete. `computeModelQuality` groups by model, harness and effort for the originating and correcting roles, with effective verdicts, first-pass rate, excluded findings, repair rate and split usage. `listUnreviewedExecutions` lists Executions with a Report and no review. Both are exposed through routes, SDK `reviews.quality` / `reviews.unreviewed`, and two MCP read tools. No model is called; no account fields are returned.

## Changes

| Path | Change |
| ---- | ------ |
| apps/api/src/modules/reviews/reviews.quality.ts (+ .test.ts) | new: computeModelQuality, listUnreviewedExecutions, service wrappers |
| apps/api/src/modules/reviews/reviews.routes.ts, reviews.controller.ts | routes `/reviews/quality`, `/reviews/unreviewed` |
| apps/api/src/modules/reviews/reviews.repository.ts | two tenant-wide list functions (reviews with findings, remediations) |
| apps/api/src/modules/delivery/delivery.quality-source.ts, index.ts | new delivery-owned read of Executions + ExecutionUsage rollup, exported via index |
| sdk/src/types/reviews.ts, sdk/src/resources/reviews.ts | quality and unreviewed schemas, `quality()`, `unreviewed()` |
| mcp/src/review-tools.ts, tool-policy.ts, review-tools.test.ts, server.test.ts | tools `review_quality`, `review_unreviewed`; tool count 208 to 210 |

## Contracts added or changed

GET `/reviews/quality?since&until&project&briefSize&briefKind&harness&model&effort&role`; GET `/reviews/unreviewed?project&since&role`; MCP `review_quality`, `review_unreviewed` (orchestrator read, `delivery.review`).

## Decisions taken and deviations

- Delivery owns the Execution/usage read (`listQualityExecutions`), so reviews does not import a delivery repository or query delivery tables. Out-of-scope but required by the module rules.
- `executions` counts implementation plus corrective Executions; reviewer Executions appear only in `byWork.review`.
- Repair attempts = remediations with outcome addressed, verified or unsuccessful; repairVerified = verified. Repair stats are populated for role `correcting` only.
- Findings with attribution `unknown` are counted in `excludedFindings.unknown` even when cause is `implementation`.
- Human review = `reviewerExecutionId` null; agent review otherwise.
- `since`/`until` accept ISO dates and filter on Execution creation time. Attempt order uses all tenant Executions regardless of filters.
- Model family comes from the Execution column, else `resolveCatalogModel` with `recordObservation: false`.
- MCP descriptions for the two new tools come from the brief; `guidance/reviews.md` has no section for them, so they are tested against the brief text, not the guidance file.
- Per-Execution usage uses the ExecutionUsage rollup (no recomputation); `measured` is true when a rollup exists.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm --filter @876/projects-api exec vitest run src/modules/reviews` | 3 files, 45 tests passed | observed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/__tests__/module-boundaries.test.ts` | 3 failures, none from my files: reviews.repository.ts and reviews.service.ts (repository import), delivery.decision-insights.ts, delivery.decision-references.ts, delivery.repository.ts, delivery.decision-migration.integration.test.ts (docs/plans tables) | observed |
| `pnpm --filter @876/projects exec vitest run src/resources/reviews` | 7 passed (no new SDK test added) | observed |
| mcp `pnpm exec vitest run` | 78 files, 741 tests passed | observed |
| mcp tsc --noEmit | exit 0 | observed |
| eslint on changed files | clean | observed |
| API/SDK types | not checked on this host | not run |

## Out-of-scope edits

delivery.quality-source.ts and delivery/index.ts (delivery-owned read); reviews.repository.ts (two list functions); mcp/src/tool-policy.ts (policy entries).

## Not done

No SDK test for `quality()` / `unreviewed()`; no DB integration test. No `TODO(guidance)`.

## Notes for the orchestrator

`guidance/reviews.md` should gain sections for `review_quality` and `review_unreviewed` (brief text used). Priorities of the `/reviews/quality` route before `/reviews` are unaffected (distinct paths).

## Orchestrator review

Accepted (attempt 1). computeModelQuality read in full; API reviews+delivery and MCP suites pass (observed). Defects logged (in-memory tenant-wide scan, missing guidance sections).
