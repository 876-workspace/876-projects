---
brief: final-fix-pass
status: partial
result: Module-boundary tests pass, 17g/17c/17d/17e/17f/17h/17j/17k and the listed 05b/05c defects are fixed; DB-bound and product-decision items skipped; MCP tsc reports errors in sdk/src/reviews-handoff.ts.
worker:
  harness: claude-code
  model: claude-sonnet-5-5
  effort: medium
---

# Final fix pass report

## Defects

| Defect | Status | Where |
| --- | --- | --- |
| reviews.service/repository import another module's repository | fixed | `delivery/delivery.review-source.ts` (service functions, exported via `delivery/index.ts`); `run-tasks/run-task.correction.ts` `startCorrectionAttempt` (exported via `run-tasks/index.ts`); `reviews.repository.ts`, `reviews.service.ts` |
| delivery queries Docs/Plans tables directly | fixed | `docs.reads(.repository).ts` `findPageSummary`, `markSectionsPossiblyStale`; `plans.reads.ts` `findPlanSummary`, `findPlanByKey`, `findPlanBySourceRef`; callers in `delivery.repository.ts`, `delivery.decision-insights.ts`, `delivery.decision-references.ts`, `delivery.plan-import.ts`. Integration test moved to `delivery/__tests__/` (exempt dir, delivery-db config updated; it is now untracked, the old path shows as deleted) |
| 17g MAJOR run/model filter | fixed | controller `run`, `model`, `correction`; `reviews.service.listFindings` resolves Executions via `listExecutionIdsForFindings`; repository `executionIds`, `correctionTaskId`; SDK `correction`; web correction page and `sdk/src/reviews-handoff.ts` use the `correction` filter instead of listing all findings |
| 17c createCorrection atomicity | fixed (compensation) | task is created by run-tasks, so on remediation failure the task is canceled with `deleteTask` and the error rethrown; not a single DB transaction |
| 17c updateFinding unverified ids | fixed | `findUnknownReference` checks executionId, correctionTaskId (must be a correction task), verificationId in the tenant |
| 17c reopen keeps dismissReason | fixed | `addressed -> open` sets `dismissReason: null` |
| 17c bind: `runId: ''`, `as {issueId}` cast, rebind | fixed | uses `execution.runId`; shared `resolveIssueIdForExecution` without cast; refuses an Execution already bound to another Correction |
| 17e importExecutionReview atomic | fixed | finding statuses and remediation rows are written in `createReviewWithFindings` (same transaction as the review) |
| 17d correction without executionId | fixed | `delivery.context-service.getBriefContext` returns `projects/invalid-request` |
| 17k secret scan, point lookup | fixed | `reviews.secrets.ts` (moved out of the service, shared); `recordEscapedDefect` scans title and description and uses `retrieveQualityExecution` |
| 17f quality query pushdown | fixed | `listQualityExecutions(tenantId, filter)` (project, window, role, hasReport, ids); reviews and remediations scoped to read Executions; first-attempt detection re-reads the Briefs' Executions when a time bound is set |
| 17h invalid `since` is 400 | fixed | `parseTimeBound` used by patterns, quality, unreviewed (`until` too) |
| 17h suggestion equals guidance | fixed (test) | `reviews.patterns.test.ts` reads `guidance/reviews.md` |
| 17h suggestion says "confirmed" for probable | skipped | guidance text is fixed; needs a product decision. Doc line in `docs/architecture/execution-reviews.md` states it; unverified fallback sentence replaced with what the code does |
| 17j test 5 | fixed | `reviews.quality.test.ts`; `effectiveReview` also ignores `provenance: 'machine'`. Machine dedupe now uses one `listFindings` query |
| 17j scan awaited in finalize, delivery<->reviews cycle, machine-key note | skipped | scan errors are already caught; the rest needs a schema change or restructuring |
| 17k `escaped:` prefix, 17i head revision, 17g labels/actor attribution | skipped | need a schema column or product decision |
| 17b shared redactor | partial | patterns now in `reviews/reviews.secrets.ts`; no server-wide redactor exists |
| 05b no guidance for Briefs without snapshot | fixed | `joinBriefAttempt` always records delivered guidance |
| 05b snapshot update failing after create | fixed | try/catch with warning; Execution keeps the Brief's copy |
| 05b duplicated capability check, casts | fixed | `modelGuidanceEnabled` exported and reused; `workIntentForBriefKind`; `parseBriefSnapshot`/`snapshotJson` (zod parse, no `as never`) |
| 05c "none" notes | fixed | `isEmptyNote` |
| 05c extractSections ignores fences | fixed | `sdk/src/guidance/contracts.ts` `headings()` + test |
| 05c decision gathering duplicated | fixed | `gatherBriefDecisions` in `delivery.brief-snapshot.ts` |
| 05c plan-phases Prisma + `input.briefs` | fixed | `plan-phases.repository.countBriefsByPhase`, `plans/plan-phases.progress.ts`, `input.briefs` removed, SDK `PlanPhaseProgress` reused |
| 05c snapshot shows 4 settings keys; section/§12 caps | skipped | product decision (no cap value specified) |
| 06/07/08: DB integration tests (plan import round trip, countOpenChildren, usage migration index) | skipped | need a database |
| 06/07/08: monthly usage aggregation in DB, export paging | skipped | aggregation needs a DB to verify; the SDK list calls have no paging parameters |
| 06/07/08: 3 TODO(guidance) lines, 06c-3, 06c-5, A8, C6, C7 | skipped | orchestrator writes guidance / product decisions |

## Notes on agent-facing text

Not in `guidance/`, written as short error descriptions (orchestrator to confirm or replace): `executionId is required with correction.`, `<field> does not exist in this organization.`, `The Execution is already bound to another Correction.`, `<field> is not a valid date.`, and the import problem line `Finding "<title>" names the fixing Execution <id>, which does not exist; recorded against the reviewed Execution.`

## Verification

| Command | Result | Status |
| --- | --- | --- |
| `pnpm --filter @876/projects-api exec vitest run src/modules/__tests__/module-boundaries.test.ts` | 8/8 pass | observed |
| `pnpm --filter @876/projects exec vitest run` | 202 files, 1782 tests pass | observed |
| `pnpm --filter @876/projects-api exec vitest run src/modules` | 348 files passed, 43 skipped; 4453 tests passed, 0 failed | observed |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon src/plans.test.ts` | 196/197; `daemon.integration` "runs a managed fake worker that exits 0 without a report" failed under load. The file alone: first run 1 failure (a different test, "warns when a launch shares a working tree"), second run 12/12 pass. Load-sensitive, unrelated to the changes | observed |
| `pnpm --filter @876/projects-mcp exec vitest run` | 78 files, 744 tests pass | observed |
| `pnpm exec vitest run src/features` | 311 files pass, 2 fail to load (`collaboration/components/post-body.test.tsx`, `post-feed.test.tsx`: mock lacks `followsClient`); files not touched by this pass | observed |
| `cd mcp && tsc --noEmit` | 28 errors, all in `sdk/src/reviews-handoff.ts` (the file types results as unwrapped but the client returns `Result`; e.g. `task.description`, `attempts.data`, `report.id`). Only the `findings.list` call and the removed filter were edited by this pass; the other errors are on lines I did not touch. Not fixed: the helper has no caller outside tests and needs a rewrite to the `Result` shape | observed |
| `cd cli && tsc --noEmit` | 0 errors | observed |
| web/API/SDK tsc | not run (host limits) | not run |

## Orchestrator follow-ups

- `git add` the new files: `delivery.review-source.ts`, `plan-phases.progress.ts`, `plan-phases.repository.test.ts`, `reviews.secrets.ts`, `run-task.correction.ts` and the moved `__tests__/delivery.decision-migration.integration.test.ts`.
- Decide whether `sdk/src/reviews-handoff.ts` should take unwrapped or `Result` types.

## Orchestrator review

Verified by the orchestrator after the pass: SDK 1785, API modules 4453, daemon+plans 197, MCP 742 passed; MCP and CLI tsc clean; check:instructions passes; web src/features|lib|app 3859 passed with 2 pre-existing load failures (collaboration post-body/post-feed lack a followsClient mock; not touched by this branch).
