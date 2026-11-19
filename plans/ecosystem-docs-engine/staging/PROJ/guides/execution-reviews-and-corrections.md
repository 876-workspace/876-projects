---
title: Execution reviews, findings, and corrections
summary: Record review verdicts on agent Executions, track findings through correction tasks, measure model quality, and detect recurring failure patterns.
layer: guides
kind: feature
sources:
  - apps/api/src/modules/reviews/reviews.service.ts
  - apps/api/src/modules/reviews/reviews.quality.ts
  - apps/api/src/modules/reviews/reviews.patterns.ts
  - sdk/src/types/reviews.ts
  - sdk/src/resources/reviews.ts
replaces:
  - /root/projects/876-projects/docs/architecture/execution-reviews.md
---

# Execution reviews, findings, and corrections

Execution Reviews record whether an Execution's work was accepted, what problems were discovered, and how those problems were corrected. Recording a review is strictly observational: it never launches an Execution, creates a correction, or modifies guidance without an explicit person or tool call.

## In plain words

After a worker Execution completes, a human reviewer or reviewer Execution records a review verdict and zero or more structured Findings. Open Findings group into a Correction task for a remediation Execution, where they are addressed and verified or dismissed. Completed reviews feed objective per-model quality statistics and recurring failure patterns.

## How to use it

1. **Submit a review:** Run the `execution.review` workflow with the target Execution, verdict, summary, and findings. The response returns the review ID and sequential finding labels (`F01`, `F02`, and so on).
2. **Track and update findings:** Update finding statuses (`open`, `addressed`, `verified`, `dismissed`) as corrections progress.
3. **Open a correction task:** Create a Correction task for open findings. When a remediation Execution joins that Correction task, context assembly injects a dedicated **Correction** section listing the task description and its open findings. Other Executions on the same Brief never receive that block.
4. **Inspect quality figures and patterns:** Read review quality metrics per model, effort, and harness, or query recurring finding patterns across Briefs.

## How it works

### Verdicts and finding taxonomy

- **Review verdicts:** `accepted`, `changes_requested`, `blocked`, or `inconclusive` (provenance: `manual`, `machine`, or `imported`). When an imported review reports `accepted` while carrying an open `critical` or `major` finding, the server downgrades the imported verdict to `changes_requested`.
- **Finding severity:** `critical`, `major`, `minor`, or `suggestion`.
- **Finding category:** `incorrect-implementation`, `missing-requirement`, `missing-test`, `regression`, `security`, `contract-violation`, `scope-violation`, `missing-docs`, `wrong-assumption`, `environment`, or `maintainability`.
- **Finding cause:** `implementation`, `brief_ambiguity`, `environment`, `preexisting`, `review_error`, or `unknown`.
- **Finding attribution:** `confirmed`, `probable`, or `unknown`.
- **Finding lifecycle:** `open` → `addressed` (linked via Remediation to a correcting Execution or Verification) → `verified` or `dismissed`.

### Quality figures and finding patterns

- **Quality denominator:** Per-model, per-effort, and per-harness metrics divide over **reviewed** Executions only; unreviewed work is reported as unknown. Findings whose cause is not `implementation` or whose attribution is `unknown` are excluded from defect rates and counted separately.
- **First-pass fidelity:** First-pass outcome always reflects the first attempt's own review and never changes after a later repair succeeds. Repair success measures verified remediations over addressed, verified, or unsuccessful remediations by correcting Executions. Costs are usage-ledger estimates, never invoices.
- **Finding patterns:** Non-dismissed `implementation` findings with `confirmed` or `probable` attribution group by category and model family. Any group with at least **3 findings across at least 2 Briefs** surfaces as a pattern.
- **Edition boundary:** Reviews, findings, corrections, quality metrics, and pattern counts are shared between Community and Cloud. Suggested guidance prose attached to a pattern requires Projects Cloud (`modelGuidance` capability); Community returns counts with `suggestion: null`. Humans always review and publish suggestions, and nothing writes to guidance automatically.

{% under-the-hood title="Under the hood" targetEntity="module:apps/api/reviews" %}
Schemas live in `sdk/src/types/reviews.ts` and `sdk/src/resources/reviews.ts`; service logic, escaped-defect handling (`reviews.escaped.ts`), quality aggregation (`reviews.quality.ts`), and pattern detection (`reviews.patterns.ts`) live under `apps/api/src/modules/reviews/`.

{% source path="sdk/src/types/reviews.ts" symbol="REVIEW_VERDICTS" role="owner" /%}
{% source path="apps/api/src/modules/reviews/reviews.service.ts" role="owner" /%}
{% source path="apps/api/src/modules/reviews/reviews.quality.ts" role="owner" /%}
{% source path="apps/api/src/modules/reviews/reviews.patterns.ts" role="owner" /%}
{% /under-the-hood %}
