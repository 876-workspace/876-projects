# Phase 17: Execution Reviews, Findings and Corrections (index)

Wave 4. Depends on Phases 04, 05, 08, 09 and 12 (accepted). Design and vocabulary: D19 (this index points to it; detail lives in the child briefs, written by the orchestrator right before Wave 4 against the code earlier phases produced).

## Goal

876 records the orchestrator's review of each agent Execution, the individual findings, the Correction work and its verification, and answers per model, effort and harness: what was reviewed, what was accepted first time, what failed, how it was repaired and by whom. It never spends AI usage to do so.

## Decisions that apply

- **D19**: Brief = assignment, Execution = attempt, Review assesses an Execution, Finding is one problem, a Correction is a typed `RunTask` (`taskClass: correction`), Verification proves resolution. No Fix entity, no Fix phase, no extra AI review.
- **D20**: a corrective Execution is bound to its Correction (`Execution.taskId`, `RunTaskAttempt`); `brief_context` returns only the assigned Correction; Reports are classified by that binding; Findings carry evidence by reference; Community stores no source code; Cloud follows up with rich Fix Briefs and typed Fix Reports.
- **D16**: a fix inside the original scope is another Execution attempt on the same Brief.
- **D08, D13**: findings and corrections use information contracts; the corrective Brief context carries only the original Brief, the Correction and its findings.

## Child briefs (all detail lives in them)

| Brief | File (written before Wave 4)          | What                                                                                                         | Worker |
| ----- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ------ |
| 17a   | `17a-review-domain-audit.md`          | Audit Execution, Report, RunTask, RunTaskAttempt, Verification, existing review services; ownership map      | Gemini |
| 17b   | `17b-review-and-finding-storage.md`   | `ExecutionReview`, `ReviewFinding` models, migration, SDK contracts, batched idempotent submit service       | Gemini |
| 17c   | `17c-corrections-and-remediation.md`  | `taskClass: correction`, `FindingRemediation`, status rules (open → addressed → verified, dismissed)         | Gemini |
| 17d   | `17d-review-mcp-and-context.md`       | `execution_review_submit`, compact reads, correction context in `brief_context`                              | Gemini |
| 17e   | `17e-review-import.md`                | Plan importer reads `### Findings` and `### Corrections` in `## Orchestrator review`                         | Gemini |
| 17f   | `17f-model-quality-queries.md`        | First-pass acceptance, rework, repair success, usage per originating and correcting model, with sample sizes | Gemini |
| 17g   | `17g-review-ui.md`                    | Review panel, Finding and Correction views, `[[finding:…]]` references, quality summary                       | Gemini |
| 17h   | `17h-finding-patterns-and-guidance.md`| Recurring-finding summaries and evidence-linked guidance suggestions (never auto-published), docs            | Gemini |
| 17j   | `17j-machine-findings.md`             | Failed verifications and out-of-scope changes become `machine` findings (deterministic, no AI)                | Gemini |
| 17k   | `17k-escaped-defects-and-guidance-tracking.md` | Escaped defects linked to the introducing Execution, escape rate, quality split by delivered guidance revision | Gemini |
| 17i   | `17i-correction-evidence-handoff.md`  | Shared-contract tests for D20, the `CorrectionHandoff` SDK helper, the Cloud handoff document                | Gemini |

Order: 17a → 17b → 17c → 17d → 17e → 17f → 17g → 17h → 17j → 17k → 17i (17i last, because it documents and tests everything). Any agy account or model may take any of them.

## Done when (phase)

1. The acceptance replay of D19 works: Gemini's Execution is reviewed with two findings, one Correction addresses both, Sonnet's attempt corrects them, verification closes them, and the queries show Gemini as originating model and Sonnet as correcting model with usage where measured.
2. No code path launches an agent or calls a model when a review, finding or Correction is recorded (a test asserts `delegate` is never invoked).
3. Two Corrections on one Brief: a worker bound to one receives only that Correction; an ordinary worker receives none; a Report is classified as implementation, corrective or review from structure alone; the original and correcting models are attributed separately.
4. Importing `plans/preferences-and-planning-records` yields this run's reviews and findings without inventing execution identity.
