# Execution reviews, findings and corrections

Reviews record whether an Execution's work was accepted, what was wrong with it and how it was corrected. Recording a review never launches anything: no Execution, correction or guidance change starts without a person or an explicit tool call.

## Vocabulary and lifecycle

- A **review** is a verdict on one Execution (`accepted`, `changes_requested`, `inconclusive`), by a person or a reviewer Execution.
- A **finding** is one problem found in a review. It has a category, severity, cause (`implementation`, `brief_ambiguity`, `environment`, `preexisting`, `review_error`, `unknown`), attribution (`confirmed`, `probable`, `unknown`) and status (`open`, `addressed`, `verified`, `dismissed`).
- A **remediation** links a finding to the Execution or Verification that corrected it.
- A **correction** is a follow-up task created for open findings (`projects_write resource correction action create`).
- Lifecycle: review submitted, findings open, correction Execution addresses them, a person or Verification verifies or dismisses them.

## Recording a review

Call the `execution.review` workflow with the Execution, verdict, summary and findings. The reply gives the review id and finding ids. Update findings with `projects_write resource finding action update`.

## Correction context

`projects_context` adds a `## Correction` block, and a `correction` object with the Correction task's description and its open findings, only when the joined Execution is assigned to a Correction (the `correction` parameter, which needs `executionId`). Other Executions on the same Brief do not receive it.

## Quality figures

Quality figures (`projects_read resource review_quality`) are per model, effort and harness over reviewed Executions. Reviewed Executions are the denominator; unreviewed work is unknown. Findings whose cause is not `implementation`, or whose attribution is `unknown`, are excluded and counted separately. Repair success is verified remediations over addressed, verified or unsuccessful remediations by the correcting Execution. The first-pass outcome comes from the first attempt's own review and never changes after a repair. Costs are estimates from the usage ledger, not bills.

## Finding patterns

`GET /reviews/patterns` and `projects_read resource review_pattern` group confirmed or probable `implementation` findings (the fixed suggestion text says "confirmed" for both) that are not dismissed by category and model family. A group with at least 3 findings across at least 2 Briefs is a pattern. Everything above is shared between Community and Cloud. The guidance suggestion on a pattern is Cloud-only (capability `modelGuidance`); Community shows counts and `suggestion: null`. Suggestions are reviewed and published by a person; nothing is written to guidance automatically.
