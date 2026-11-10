---
brief: 17a-review-domain-audit
status: complete
result: Completed research audit across all 15 review domain questions and produced the ownership map for child briefs 17b through 17h.
worker:
  harness: agy
  account: agy2
  model: gemini-3.8-flash-high
  effort: high
started: 2026-11-09T23:56:55Z
ended: 2026-11-10T00:10:00Z
attempt: 1
---

# Phase 17a report: Review domain audit

## Outcome

Complete. All 15 audit questions were thoroughly researched across the codebase, identifying the exact file paths, exported symbol names, database models, and line-level evidence. The review ownership map was created at `plans/preferences-and-planning-records/research/17a-review-domain-map.md` with complete sections for each question, a cross-reference table mapping brief terminology to codebase realities, and an explicit list of adjustments that briefs 17b through 17g require before beginning. No code, schema, or test changes were made during this audit.

## Changes

| Path                                                                               | Change                                                                                                            |
| ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `plans/preferences-and-planning-records/research/17a-review-domain-map.md`         | Created the 15-section review domain ownership map, name reconciliation table, and child brief modification list. |
| `plans/preferences-and-planning-records/reports/17a-review-domain-audit-report.md` | Created the phase completion report.                                                                              |

## Contracts added or changed

none

## Decisions taken and deviations

- Audited all 15 questions directly against active source files using targeted grep searches rather than pre-loading full directory trees.
- Proposed prefixes `executionReview: 'exrev_'`, `reviewFinding: 'rfind_'`, and `findingRemediation: 'frem_'` and verified none collide with existing entries in `ENTITY_PREFIXES`.
- Identified that there is no existing Run-level usage rollup function; Phase 08 only implements per-Execution usage recomputation in `recomputeExecutionUsage`.
- Confirmed that Brief detail views are not standalone routes in Next.js, but are embedded in the Run detail page via `<RunBriefTimeline />`.

## Verification

| Command                                                                                                       | Result                                            | Observed / not run / could not run here |
| ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- | --------------------------------------- |
| `git status && git diff --stat`                                                                               | Clean branch status verified before starting work | Observed                                |
| `pnpm exec prettier --write plans/preferences-and-planning-records/research/17a-review-domain-map.md`         | Successfully formatted markdown research artifact | Observed                                |
| `pnpm exec prettier --write plans/preferences-and-planning-records/reports/17a-review-domain-audit-report.md` | Successfully formatted report                     | Observed                                |

## Out-of-scope edits

none

## Not done

none

## Notes for the orchestrator

- **17b Migration Timestamp**: The latest migration folder is `20261109170000_usage_ledger`. 17b should use timestamp `20261109180000_execution_reviews_and_findings`.
- **17c Task Classes**: `TASK_CLASSES` in `sdk/src/work-structure.ts:42` currently contains `['work', 'verification', 'integration', 'system']`. 17c must add `'correction'` to `TASK_CLASSES`. Note that `SEMANTIC_TASK_CLASSES` in `sdk/src/work-structure.ts:54` will need conscious consideration: if `'correction'` is not added there, `isSemanticTaskClass` will exclude correction tasks from projection numbers and live headline selection.
- **17c Attempt Creator**: The existing function that creates `RunTaskAttempt` rows is `writeTaskAttempt` in `apps/api/src/modules/run-tasks/run-task.attempt.repository.ts:50`.
- **17d Brief Context Join**: `handleBriefContext` in `mcp/src/handlers.ts:3067` joins an execution to a brief via `client.delivery.briefs.attempt`, which maps to `joinBriefAttempt` in `apps/api/src/modules/delivery/delivery.execution-service.ts:1234`.
- **17g Brief Route**: Brief details are hosted at `/runs/[runId]?section=briefs` via `<RunBriefTimeline />`, not at a separate `/briefs/[briefId]` URL.

## Orchestrator review

Accepted (attempt 1). Map has 15 sections; only the map and report were added (no code touched).
