# Phase 17g: Review, finding and correction UI

Size: M. Worker: Gemini (any agy account). Index: `briefs/17-reviews-findings-corrections.md`. Depends on 17f (accepted) and Phase 12 (accepted: shared Markdown renderer, decision chips, S/M/L badges).

## Goal

Execution and Brief pages show reviews and findings; a Correction page shows its findings and attempts; `[[finding:F01]]` mentions render as chips with a hover card; a small quality summary table uses `review_quality` data. Read-only pages plus the finding status actions. Permissions follow the API.

## Decisions that apply

- **D19**: Brief stays the original assignment; corrections appear under it; unreviewed shows "not reviewed", never "accepted".
- **Phase 12 rules**: UI visibility is not authorization; hover card on desktop and sheet on mobile, keyboard and screen-reader accessible; no data shown without read permission.
- Frontend rules: start at `.agents/rules/frontend/index.md` and read only matching rows. Copy comes from `guidance/reviews.md` where it has text; other UI labels are plain nouns (Review, Findings, Correction, Verdict, Severity, Cause, Status).

## Context

- Execution detail and Brief detail routes, the shared Markdown renderer's reference-node extension point (where Phase 12 registered `decision` mentions) and the decision chip and hover-card components: 17a §9 lists their real paths. Reuse them; do not create a second renderer or chip.
- Data: `sdk.reviews.list`, `sdk.reviews.findings.list`, `sdk.reviews.findings.update`, `sdk.reviews.corrections.create`, `sdk.reviews.quality` (17b, 17c, 17f).
- Mention syntax: `[[finding:F01]]` inside a report or review resolves by label within the Execution; `[[finding:<id>]]` anywhere resolves by id. Add the parser beside `sdk/src/decision-mentions.ts` (04c) as `sdk/src/finding-mentions.ts`.

## Scope

You may change only the files 17a §9 names for the Execution page, Brief page, Markdown reference extension and chip/hover-card reuse, plus new files under the same feature folders (`ReviewPanel`, `FindingList`, `FindingChip`, `CorrectionPage`, `QualitySummary`), `sdk/src/finding-mentions.ts` and its test, and tests next to each component.

## Steps

1. **Mentions**: `parseFindingMentions(markdown)` returns `{ raw, ref, kind: 'label' | 'id' }[]`; chip renders `F01 · severity · status`; hover card shows title, severity, category, cause, status and the first evidence line; the card fetches nothing unless the viewer can read the finding.
2. **Execution page**: a Review section listing each review (verdict badge, reviewer or "imported", date, summary) and its findings (label, title, severity badge, cause, status, remediation history collapsed). "Not reviewed" when none. Status actions (`Mark addressed`, `Mark verified`, `Dismiss`) call `findings.update` and are hidden unless the user can write.
3. **Brief page**: attempts list gains a "Review" column (verdict or "not reviewed") and, under the Brief, a "Corrections" group listing correction tasks with their finding labels and status.
4a. **Report page**: using `reviews.reports.work` (17c), show for a corrective report "Corrective report for C01", the findings it addressed, the source Execution and model, and the correcting model, harness and effort. An implementation report shows nothing extra. A report's kind is never guessed from its text.
4. **Correction page** (route beside the task page): objective, findings, original Brief link, original Execution (model, harness, effort), correcting Executions and their models, verification links.
5. **Quality summary**: a table on the project agent-activity page (or the page 17a §9 names): model, effort, harness, reviewed, coverage, first-pass rate, findings, repair rate, with the `notes` from the API printed under it and "n/a" for null figures. No chart, no ranking, no sorting by quality.
6. Empty, loading and error states for each; mobile layouts stack; all badges have text, not color alone.

## Tests to write

1. `parseFindingMentions` handles label, id, repeated and unknown forms.
2. Component tests: review panel with two findings renders both; no reviews renders "Not reviewed"; verified action hidden without write permission; null rates render "n/a".
3. Brief attempts table shows "not reviewed" for an unreviewed attempt.
4. Quality table prints the API `notes`.

## Done when

- The component and SDK tests above pass with `pnpm exec vitest run <files>`. Observed.
- Web types and Next build: not checked on this host (shared rules §4).

## Not in this brief

Dashboards, graphs, review authoring forms (agents record reviews through MCP), guidance suggestions (17h).

## Report

`plans/preferences-and-planning-records/reports/17g-review-ui-report.md`.
