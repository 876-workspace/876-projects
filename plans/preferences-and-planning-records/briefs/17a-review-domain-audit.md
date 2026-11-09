# Phase 17a: Review domain audit (research only, no code)

Size: S. Worker: Gemini (any agy account). Index: `briefs/17-reviews-findings-corrections.md`. Depends on Phases 04, 05, 08, 09 and 12 (accepted).

## Goal

Produce the ownership map that 17b to 17h rely on. No file outside the report and the map changes.

## Context

Decision D19 (`decisions/D19-reviews-findings-corrections.md`) adds `ExecutionReview`, `ReviewFinding` and `FindingRemediation`, and makes a Correction a `RunTask` with `taskClass: 'correction'`. Everything else is reused. This brief confirms the names the later briefs use.

## Scope

You may create only `plans/preferences-and-planning-records/research/17a-review-domain-map.md`, plus the report.

## Steps

Answer each question with the file path, the exported name and one line of evidence from the code. Use `grep -rn` and read the file around the hit. If the answer is "not found", write that.

1. `RunTask` (`apps/api/prisma/schema/delivery.prisma`): which columns exist; where `taskClass` is validated (`sdk/src/work-structure.ts` `TASK_CLASSES`) and which code paths filter on it (`grep -rn "taskClass" apps sdk mcp cli --include=*.ts`). List every place that would treat an unknown class `correction` wrongly (counts toward progress, projection, readiness, finalization, recovery SQL).
2. `RunTaskAttempt`: columns, who creates attempts, how an Execution is linked to a task.
3. `Verification` (`delivery.prisma`): columns, `evidenceProvenance` values, the create and update services.
4. `ExecutionReport` and the report service (`delivery.report-service.ts`, `delivery.report-repository.ts`): how a report is tied to an Execution; how `sourceRef` makes submission idempotent (copy the mechanism's name).
5. `Execution`: columns for model identity (`modelKey`, `harnessKey`, effort field name), role, `parentExecutionId`, `briefId`, and where Brief attempts are numbered (`brief-attempts.ts`).
6. Authorization: how `execution_report_submit` checks that the caller may write to the Execution's project (`handleExecutionReportSubmit` in `mcp/src/handlers.ts`, then the API route and service it calls). Name the function that resolves the tenant (`resolveEnabledTenant`) and the one that resolves access.
7. Usage after Phase 08: the table or service that holds per-Execution usage (`UsageObservation`, `ExecutionUsage`), and the function that rolls it up for a Run.
8. Plan import after Phase 07: the parser that reads a report's `## Orchestrator review` section, if it exists.
9. UI after Phase 12: the Execution detail page route, the Brief detail page route, and the shared Markdown renderer's reference-node extension point.
10. Ids: the `ENTITY_PREFIXES` entry style in `apps/api/src/platform/ids.ts`; propose prefixes `executionReview: 'exrev_'`, `reviewFinding: 'rfind_'`, `findingRemediation: 'frem_'` and confirm none is taken.
11. Error registry: how `apps/api/src/http/errors.ts` declares a code (copy one existing entry).
12. Latest migration folder name under `apps/api/prisma/migrations/` so 17b can pick a later timestamp.

13. Assignment (D20): where `brief_context` joins an Execution to a Brief (`handleBriefContext`, `briefs.attempt`, `brief-attempts.ts`), what sets `Execution.taskId`, and how a `RunTaskAttempt` is created for an Execution. Name the function 17c will extend to bind an Execution to a `correction` task.
14. Provenance (Phase 09): the fields `RepositoryChange` records per Execution (`executionId`, `baseRevision`, `headRevision`, changed paths) and the attribution read (`getAttribution` in `delivery.attribution.ts`); which of them can be null.
15. Report to work: the chain ExecutionReport → Execution (`role`, `taskId`, `briefId`, `modelKey`, `harnessKey`, `reasoningEffort`) → RunTask (`taskClass`); confirm it can be read without parsing `bodyMarkdown`.

## Output

The map has one section per question (15 of them), a table "Name used in briefs 17b-17h → real name", and a list "Briefs that must change before they start" (any name that differs). Do not edit those briefs; the orchestrator does.

## Done when

- `research/17a-review-domain-map.md` has all 15 sections, each with a path and an exported name or "not found".
- `git status` shows only the map and the report.

## Not in this brief

Any code, schema or test.

## Report

`plans/preferences-and-planning-records/reports/17a-review-domain-audit-report.md`.
