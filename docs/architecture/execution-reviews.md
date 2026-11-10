# Execution reviews, findings and corrections

Reviews record whether an Execution's work was accepted, what was wrong with it and how it was corrected. Recording a review never launches anything: no Execution, correction or guidance change starts without a person or an explicit tool call.

## Vocabulary and lifecycle

- A **review** is a verdict on one Execution (`accepted`, `changes_requested`, `inconclusive`), by a person or a reviewer Execution.
- A **finding** is one problem found in a review. It has a category, severity, cause (`implementation`, `brief_ambiguity`, `environment`, `preexisting`, `review_error`, `unknown`), attribution (`confirmed`, `probable`, `unknown`) and status (`open`, `addressed`, `verified`, `dismissed`).
- A **remediation** links a finding to the Execution or Verification that corrected it.
- A **correction** is a follow-up task created for open findings (`correction_create`).
- Lifecycle: review submitted, findings open, correction Execution addresses them, a person or Verification verifies or dismisses them.

## Recording a review

Call `execution_review_submit` with the Execution, verdict, summary and findings. The reply gives the review id and finding ids. Update findings with `finding_update`.

## Correction context

A correction Execution receives a Correction context block listing the findings it must fix. When the repository cannot supply it, the fallback is a plain Markdown list of finding titles and descriptions in the Brief.

## Quality figures

Quality figures (`review_quality`) are per model, effort and harness over reviewed Executions. Reviewed Executions are the denominator; unreviewed work is unknown. Findings whose cause is not `implementation`, or whose attribution is `unknown`, are excluded and counted separately. Repair success is verified remediations over addressed, verified or unsuccessful remediations by the correcting Execution. The first-pass outcome comes from the first attempt's own review and never changes after a repair. Costs are estimates from the usage ledger, not bills.

## Finding patterns

`GET /reviews/patterns` and `review_patterns` group confirmed or probable `implementation` findings that are not dismissed by category and model family. A group with at least 3 findings across at least 2 Briefs is a pattern. Everything above is shared between Community and Cloud. The guidance suggestion on a pattern is Cloud-only (capability `modelGuidance`); Community shows counts and `suggestion: null`. Suggestions are reviewed and published by a person; nothing is written to guidance automatically.
