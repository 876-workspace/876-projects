---
id: D19
status: accepted
date: 2026-11-09
decided-by: orchestrator
---

# D19: Reviews, Findings and Corrections measure the quality of agent work

## Status

Accepted (orchestrator, 2026-11-09), answering the user's question about what to call and where to store work that corrects a phase.

## Context

The user: weaker models make mistakes and the orchestrator reviews, finds defects, and sometimes writes another brief to fix them. A Brief should not be a fix, and a fix should not be a Phase. They want to track what each model gets right and wrong, per model, effort and harness, without spending AI usage on the tracking. Today a review lives only in the handwritten `## Orchestrator review` section of a report.

## Decision

- **Vocabulary.** Brief = assignment. Execution = attempt (model, harness, effort). Report = the worker's claim. **Execution Review** = the assessment of one Execution. **Review Finding** = one identified problem. **Correction** = the work that addresses findings. **Verification** = evidence that a finding is resolved.
- **New entities:** `ExecutionReview` (append-only, one per assessment of an Execution; verdict `accepted | changes_requested | blocked | inconclusive`), `ReviewFinding` (category, severity, cause, attribution confidence, evidence, status `open | addressed | verified | dismissed`) and `FindingRemediation` (links a finding to the Correction task, the corrective Execution and the Verification, with an outcome; many per finding).
- **A Correction is a typed `RunTask`** (`taskClass: correction`), not a new table, not a Phase and not a new Brief. Corrections inside the original scope are new Execution attempts on the same Brief (D16 stands). New scope becomes a new Issue or Brief linked to the finding. A trivial fix links the finding directly to the corrective Execution, with no task.
- **No extra AI usage.** The orchestrator records the review it already performs with one batched call (`execution_review_submit`). Projects never launches a reviewer, never summarizes reports with a model, and never calls `delegate` because a finding or Correction was recorded.
- **Measurement.** Metrics use reviewed Executions as the denominator. Unreviewed means unknown. The originating model and the correcting model are separate roles. Cause and attribution confidence are separate from the model association. Every metric shows its sample size and review coverage.
- **Learning.** Repeated confirmed findings surface as evidence-linked guidance suggestions. Nothing is published automatically; Cloud applies accepted ones through model guidance (D15), and Community keeps the findings data.
- **Repository fallback.** Reviews keep the `## Orchestrator review` section and gain optional `### Findings` (F01…) and `### Corrections` (C01…) subsections that the plan importer reads.

## Rationale

The substrate exists (Execution, Report, RunTask, Verification). The missing piece is the assessment record. Findings as rows make "which model fails at what" a query instead of a reading task, and keep the original assignment recognizable.

## Alternatives considered

- Fix or Repair entity: rejected; duplicates RunTask and Execution attempts.
- Fix as a Phase or Brief: rejected; phases describe intended work and briefs describe assignments.
- Automatic AI review of every report: rejected; it spends the usage this feature exists to save.

## Consequences

Phase 17 adds the entities, services, MCP tool, importer support, queries, UI and guidance suggestions. Until then this run records findings in the report format above (runbook §4).
