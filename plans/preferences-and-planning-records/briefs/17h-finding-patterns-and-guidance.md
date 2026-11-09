# Phase 17h: Recurring finding patterns and guidance suggestions

Size: S. Worker: Gemini (any agy account). Index: `briefs/17-reviews-findings-corrections.md`. Depends on 17g (accepted) and Phase 02 (model guidance, Cloud-only).

## Goal

The API reports confirmed finding patterns by category and model family, and offers a guidance suggestion with supporting finding ids when a pattern repeats. Cloud (capability `modelGuidance` on) shows the suggestion for a person to publish through model guidance. Community shows the pattern counts and no suggestion. Nothing is published, rewritten or launched automatically. Docs for the whole Phase 17 are written here.

## Decisions that apply

- **D19**: suggestions are evidence-linked and reviewed by a person; no autonomous guidance changes; no paid model.
- **D15**: model guidance exists only when `RuntimeCapabilities.modelGuidance` is true.

## Context

- Findings and remediations: `apps/api/src/modules/reviews/`. Capability check: how 02b gates model guidance (`modelGuidanceForExecution` and the capability lookup in `apps/api/src/modules/guidance/guidance.service.ts`).
- Suggestion text: `guidance/reviews.md` §"Guidance suggestion".
- The run's own mistake log is a fixture: `plans/preferences-and-planning-records/guidance/gemini-observed-mistakes.md`.
- Docs: `docs/architecture/` and `docs/projects/mcp-agent-guide.md` (Phase 15 updates these; add a section "Reviews, findings and corrections").

## Scope

You may change only: `apps/api/src/modules/reviews/reviews.patterns.ts` (new) and its test, `reviews.routes.ts` and `reviews.controller.ts` (one route), `sdk/src/types/reviews.ts` and `sdk/src/resources/reviews.ts` (`patterns`), `mcp/src/review-tools.ts` and its test (one tool), the tool-count tests, `docs/architecture/execution-reviews.md` (new), and the section in `docs/projects/mcp-agent-guide.md`.

## Steps

1. `computeFindingPatterns(tenantId, { since?, minCount = 3, minBriefs = 2 })`: group findings with attribution `confirmed` or `probable`, cause `implementation` and status not `dismissed` by `(category, modelFamily of the originating Execution)`. A group is a **pattern** when it has at least `minCount` findings across at least `minBriefs` distinct Briefs. Return `{ category, modelFamily, count, briefs, findingIds, firstSeen, lastSeen, suggestion: string | null }`.
2. `suggestion` is the exact sentence from `guidance/reviews.md` with `{category}`, `{count}`, `{model family}`, `{briefs}`, `{ids}` filled in, and only when the capability `modelGuidance` is on; otherwise `null`. Nothing is written to guidance.
3. Route `GET /reviews/patterns` and MCP read tool `review_patterns` with description `Recurring confirmed finding categories by model family, with supporting finding ids and counts.` (orchestrator and full profiles).
4. `docs/architecture/execution-reviews.md`: the vocabulary of D19, the lifecycle, the record shapes, how to record a review (`execution_review_submit`), the Correction context block, the repository fallback format, how quality figures are defined (copy the definitions from the comments in `reviews.quality.ts`), what is Cloud-only (suggestions) and what is shared (everything else), and the rule "recording a review never launches anything". Add the same facts in one short section to the MCP agent guide.

## Tests to write

1. Three confirmed `implementation` findings of category `missing-test` on `gemini` across two Briefs form a pattern; two findings, or three on one Brief, do not.
2. Findings with cause `environment`, attribution `unknown` or status `dismissed` are not counted.
3. With `modelGuidance` off, `suggestion` is `null` and counts remain; with it on, the sentence matches exactly (`toBe`).
4. The module never imports the guidance repository's write functions (assert on its import list).

## Done when

- `pnpm --filter @876/projects-api exec vitest run src/modules/reviews` passes. Observed.
- `pnpm exec vitest run` and `pnpm exec tsc --noEmit` in `mcp` pass. Observed.
- The doc exists and `pnpm check:instructions` still passes if it covers docs. Observed or not applicable.

## Not in this brief

Measuring whether a guidance change improved results (a later Issue). AI contradiction or pattern analysis.

## Report

`plans/preferences-and-planning-records/reports/17h-finding-patterns-and-guidance-report.md`.
