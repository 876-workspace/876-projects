---
brief: 17h-finding-patterns-and-guidance
status: complete
result: Finding patterns route, SDK method, MCP tool review_patterns and docs added.
worker:
  harness: claude-code
  account: default
  model: claude-sonnet-5-5
  effort: low
started: 2026-11-10T02:50:00Z
ended: 2026-11-10T03:05:00Z
attempt: 1
---

# Phase 17h report: Recurring finding patterns and guidance suggestions

## Outcome

computeFindingPatterns groups confirmed/probable implementation findings (not dismissed) by category and originating model family; a pattern needs at least 3 findings across 2 Briefs. The suggestion sentence is filled in only when modelGuidance is on, otherwise null. Nothing is written to guidance. Route, SDK method, MCP tool and docs done.

## Changes

| Path | Change |
| ---- | ------ |
| apps/api/src/modules/reviews/reviews.patterns.ts (+test) | new |
| apps/api/src/modules/reviews/reviews.quality.ts | extracted exported modelFamilyResolver (reused by patterns) |
| apps/api/src/modules/reviews/reviews.routes.ts, reviews.controller.ts | GET /reviews/patterns |
| sdk/src/types/reviews.ts, sdk/src/resources/reviews.ts | findingPatterns schemas, reviews.patterns() |
| mcp/src/review-tools.ts (+test), tool-policy.ts, server.test.ts | review_patterns, count 211 |
| docs/architecture/execution-reviews.md, docs/projects/mcp-agent-guide.md | docs |

## Contracts added or changed

GET /v1/organizations/:org/reviews/patterns (since, minCount, minBriefs); MCP review_patterns; SDK reviews.patterns.

## Decisions taken and deviations

Capability read via providers.runtimeFeatures (same as guidance service) since the guidance index does not export it. Findings from tenant-wide repository.listFindings.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| api vitest src/modules/reviews | pass | observed |
| module-boundaries test | 3 failures, all known (reviews repository import, delivery decision files) | observed |
| mcp vitest run | 742 passed | observed |
| mcp tsc --noEmit | clean after SDK type fix | observed |
| pnpm check:instructions | passed | observed |
| api/sdk tsc | types not checked on this host | not run |

## Out-of-scope edits

reviews.quality.ts: helper extraction to avoid duplicating family resolution.

## Not done

none

## Notes for the orchestrator

Docs file wording for Correction context fallback is a short description, not copied from code.

## Orchestrator review

Accepted (attempt 1). computeFindingPatterns read in full; API reviews and MCP suites pass, check:instructions passes (worker, observed). Minor defects logged.
