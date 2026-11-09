# Phase 17f: Model-quality queries

Size: M. Worker: Gemini (any agy account). Index: `briefs/17-reviews-findings-corrections.md`. Depends on 17e (accepted), Phase 08 (usage ledger) and Phase 09 (attribution).

## Goal

`GET /reviews/quality` and the MCP tool `review_quality` answer, per model, effort and harness: how many Executions were reviewed, how many were accepted first time, findings per reviewed Execution, rework, repair success, and the usage spent on first attempts versus corrections. Every figure carries its sample size and review coverage. No model is called.

## Decisions that apply

- **D19**: reviewed Executions are the denominator; unreviewed is unknown; originating model and correcting model are separate roles; cause and attribution confidence are separate from model association; first-pass outcome never changes after a repair.
- **D11**: usage is measured tokens and calculated cost from the ledger; show "unknown" when no observations exist; never estimate from text; personal-account details never appear.

## Context

- Reviews, findings, remediations: `apps/api/src/modules/reviews/` (17b, 17c). Execution model identity columns and attempt numbering: 17a §5 (`modelKey`, `harnessKey`, effort field, `brief-attempts.ts`).
- Usage per Execution: the rollup table or function named in 17a §7 (`ExecutionUsage`, built on `UsageObservation`). Reuse it; do not recompute.
- Model family: `resolveCatalogModel()` in `apps/api/src/modules/ai-catalog/ai-catalog.resolver.ts` with `recordObservation: false`.
- Brief size: `Brief.size` (Phase 05).

## Scope

You may change only: `apps/api/src/modules/reviews/reviews.quality.ts` (new) and its test, `reviews.routes.ts` and `reviews.controller.ts` (one route), `sdk/src/types/reviews.ts` (quality schemas), `sdk/src/resources/reviews.ts` (`quality`), `mcp/src/review-tools.ts` and its test (one tool), the tool-count tests, and `guidance/reviews.md` is read only.

## Steps

1. Definitions (write them as code comments above each function; they are the contract):
   - **Reviewed Execution**: an Execution with at least one `ExecutionReview` where `verdict` is not `inconclusive`.
   - **First attempt of a Brief**: the Execution with the lowest attempt number on that Brief (17a §5) whose `taskId` is not a `correction` task. An Execution bound to a Correction (the `classifyReport` rule, D20) is **corrective**, never a first attempt, and never counted as a first-pass sample. `reviewer` Executions are counted under their own role.
   - **First-pass accepted**: the first attempt's first review has verdict `accepted` and no finding with `cause` `implementation` and severity `critical|major` in that review.
   - **Findings per reviewed Execution**: findings across its reviews divided by reviewed Executions.
   - **Rework**: Executions on the same Brief after the first, plus Correction tasks.
   - **Repair success**: for remediations by a correcting Execution, findings that reached `verified` divided by findings that were `addressed` or `unsuccessful` by it.
2. `computeModelQuality(tenantId, filter)` where `filter = { since?, until?, project?, briefSize?, briefKind?, harness?, model?, effort?, role: 'originating' | 'correcting' }`. Group rows by `(modelKey, modelFamily, harnessKey, effort)`. Return per group: `executions`, `reviewed`, `unreviewed`, `reviewCoverage` (reviewed/executions), `firstPassAccepted`, `firstPassRate` (null when no first attempts were reviewed), `findings`, `findingsBySeverity`, `findingsByCategory`, `reworkExecutions`, `repairAttempts`, `repairVerified`, `repairRate` (null when no repair attempts), `usage: { measured: boolean, inputTokens, outputTokens, calculatedCost }` split into `firstAttempt` and `corrections`, each null when no observation exists.
3. The response also returns `byWork: { implementation, corrective, review }` counts of Executions per model group, so a corrective attempt is counted once, as corrective. Originating role groups by the model of the reviewed Execution; correcting role groups by the model of the Execution that appears in a remediation. A finding whose `cause` is not `implementation` is excluded from `findings` of the originating model and counted under `excludedFindings: { brief_ambiguity, environment, preexisting, review_error, unknown }`. Attribution `unknown` is counted in `excludedFindings.unknown`.
4. Every group has `sampleSize` (reviewed Executions). The response has a top-level `notes` array: `"Unreviewed work is unknown, not successful."` and `"Costs are estimates from the usage ledger, not bills."` and, when a group has `reviewed < 5`, `"Small samples: do not rank models on them."`.
4a. **Effective verdict.** An Execution can have several reviews. Its effective verdict is the latest review by a human reviewer if one exists, otherwise the latest review by an agent reviewer; `inconclusive` reviews never override a decisive one. Use the effective verdict wherever "reviewed" or "accepted" is counted, and return `reviewers: { human, agent }` counts.
4b. **Coverage gaps.** Add `GET /reviews/unreviewed?project&since&role` and MCP `review_unreviewed`: Executions that finished with a Report and have no review, newest first, with brief, model, harness and effort. This is the orchestrator's "work awaiting review" list. Description: `Finished Executions with a report and no review, so nothing is accepted by default.`
5. Route `GET /reviews/quality?…` and MCP `review_quality` (read tool, orchestrator and full profiles). The MCP description is: `Per model, effort and harness: reviewed work, first-pass acceptance, findings, rework, repair success and measured usage, with sample sizes. Unreviewed work is shown as unknown.` Parameter texts are the field names.
6. Privacy: the query returns no account identifiers and no user ids; a personal-subscription execution contributes only totals.

## Tests to write

(Use fixtures through the repository layer; no AI calls.)
1. Two Executions of one model, one reviewed accepted, one unreviewed: `executions 2, reviewed 1, reviewCoverage 0.5`, `firstPassRate 1`.
2. First attempt reviewed `changes_requested` with 2 `implementation` findings, then a correcting Execution of another model verifies both: originating group shows 2 findings and `firstPassRate 0`; correcting group shows `repairRate 1`; the first attempt's rate stays 0 after verification.
3. A finding with cause `environment` is excluded from the originating count and appears in `excludedFindings.environment`.
4. Usage: observations for the first attempt and the correction are reported separately; an Execution without observations yields `usage: null`, not zero.
5. Filters by `briefSize`, `harness`, `effort` and date window.
6. `notes` contains the small-sample line when `reviewed < 5`.
7a. Effective verdict: an agent review `changes_requested` followed by a human review `accepted` counts as accepted; an `inconclusive` later review changes nothing.
7b. `unreviewed` lists a finished Execution with a Report and no review, omits a reviewed one, and omits Executions without a Report.
7. One Execution bound to a Correction is counted as `corrective` and not as a first attempt; a reviewer Execution is counted as `review`.
8. Findings addressed by a corrective Execution are attributed to the correcting model for repair statistics and to the source model for defect statistics, never both for the same role.
9. No result field contains `account`, `userId` or the hashed account reference.

## Done when

- `pnpm --filter @876/projects-api exec vitest run src/modules/reviews` passes. Observed.
- `pnpm exec vitest run` and `pnpm exec tsc --noEmit` in `mcp` pass. Observed.
- `pnpm --filter @876/projects exec vitest run src/resources/reviews` passes. Observed.

## Not in this brief

UI (17g). Dashboards. Ranking models; the output is facts and sample sizes only.

## Report

`plans/preferences-and-planning-records/reports/17f-model-quality-queries-report.md`.
