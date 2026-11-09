# Phase 17k: Escaped defects and guidance-revision tracking

Size: M. Worker: Gemini (any agy account). Index: `briefs/17-reviews-findings-corrections.md`. Depends on 17j (accepted) and Phase 05b (accepted, with the `guidance` field in the Execution snapshot).

## Goal

A bug found after the work was accepted can be linked to the Execution that introduced it, and the quality query shows an escape rate per model. The quality query can also split a model's results by the revision of one guidance document that was delivered to its Executions, so a change in guidance can be compared before and after.

## Decisions that apply

- **D19**: Findings carry cause and attribution confidence; unreviewed is unknown; sample sizes always shown.
- **D20**: evidence by reference; the originating and correcting roles stay separate.
- **D13 / 05b**: the Execution snapshot records what was delivered; `Execution.briefSnapshot.guidance` lists `{ slug, revisionId, kind }`.

## Context

- Finding columns `escaped Boolean` and `linkedIssueId String?` from 17b. Review service `submitExecutionReview` (17b); quality module `reviews.quality.ts` (17f) with `computeModelQuality`.
- Issue lookup: `issues` service (`grep -rn "retrieveIssue" apps/api/src/modules`; use the existing function and tenant check).
- Snapshot: `briefSnapshotSchema` (05b); `Execution.briefSnapshot` JSON.
- Tool text: `guidance/reviews.md` §`escaped_defect_record`.

## Scope

You may change only: `apps/api/src/modules/reviews/reviews.escaped.ts` (new) and its test, `reviews.quality.ts` and its test, `reviews.routes.ts` and `reviews.controller.ts` (one route), `sdk/src/types/reviews.ts` and `sdk/src/resources/reviews.ts`, `mcp/src/review-tools.ts` and its test (one tool), and the tool-count and tool-budget tests.

## Steps

1. `recordEscapedDefect(organizationId, actor, { issueId, executionId?, title, description, category?, severity? })` in `reviews.escaped.ts`:
   - the Issue must exist in the tenant (existing not-found error); when `executionId` is given it must be in the same project as the Issue;
   - create one `ExecutionReview` through the 17b repository on that Execution with `verdict: 'changes_requested'`, `provenance: 'manual'`, `summaryMarkdown: 'Defect found after acceptance.'`, `sourceRef: 'escaped:' + issueId + ':' + (executionId ?? 'unknown')` (idempotent), and one finding `{ title, description, category: category ?? 'incorrect-implementation', severity: severity ?? 'major', escaped: true, linkedIssueId: issueId, cause: 'implementation', attribution: executionId ? 'probable' : 'unknown' }`;
   - when `executionId` is absent there is no Execution to attach to: return `projects/invalid-request` with the reason "Name the Execution that introduced the defect; if you do not know it, say so in the Issue instead." (so unknown attribution never creates an orphan finding).
2. Route `POST /escaped-defects`; SDK `reviews.escaped.record`; MCP tool `escaped_defect_record` (texts from `guidance/reviews.md`; orchestrator and full profiles).
3. Quality (`reviews.quality.ts`): add per group `escapedFindings` (count of findings with `escaped: true` on the group's reviewed Executions), `acceptedExecutions` (Executions whose effective verdict was `accepted`), and `escapeRate = escapedFindings / acceptedExecutions` (null when `acceptedExecutions` is 0). The `notes` array gains `"Escaped defects are bugs reported after acceptance; a low count can also mean few bugs were reported."`.
4. Guidance tracking: add the optional filter `guidance=<slug>`. When present, split every group additionally by the `revisionId` of that slug found in `Execution.briefSnapshot.guidance` (`"none"` when the Execution has no such entry), returning `byGuidanceRevision: { [revisionId]: { executions, reviewed, firstPassRate, findings } }` with sample sizes. The `notes` array gains `"Comparing guidance revisions shows a change in results, not proof that the guidance caused it."`.

## Tests to write

1. Recording an escaped defect creates a review with `changes_requested` and one finding with `escaped: true`, `linkedIssueId`, attribution `probable`; calling it twice creates one.
2. Without `executionId` → `projects/invalid-request` with the exact reason; nothing written.
3. An Execution from another project than the Issue is rejected.
4. Quality: a model group with 4 accepted Executions and 1 escaped finding has `escapeRate` 0.25; with no accepted Executions it is null.
5. Guidance split: Executions with snapshot guidance `models/gemini-flash` revision `r1` (2 Executions) and `r2` (3 Executions) produce two entries with the right counts; an Execution without it falls under `none`.
6. The `notes` lines are present when the fields are used.
7. MCP tool calls `reviews.escaped.record` once and surfaces the registry error for the no-Execution case.
8. No import of the delegation modules or an AI client from the new module.

## Done when

- `pnpm --filter @876/projects-api exec vitest run src/modules/reviews` passes, then the whole `src/modules/delivery` suite. Observed.
- `pnpm exec vitest run` and `pnpm exec tsc --noEmit` in `mcp` pass. Observed.

## Not in this brief

Automatically detecting escaped defects, linking by commit blame (later Issues), UI for either (a follow-up to 17g), Cloud dashboards.

## Report

`plans/preferences-and-planning-records/reports/17k-escaped-defects-and-guidance-tracking-report.md`.
