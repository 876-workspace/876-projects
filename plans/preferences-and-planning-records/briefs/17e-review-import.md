# Phase 17e: Plan import reads reviews, findings and corrections

Size: M. Worker: Gemini (any agy account). Index: `briefs/17-reviews-findings-corrections.md`. Depends on 17d (accepted) and Phase 07 (accepted: `parsePlanningFolder`, `delivery.plan-import.ts`).

## Goal

Importing a planning folder turns each report's `## Orchestrator review (attempt N)` section, including `### Findings` and `### Corrections`, into `ExecutionReview`, `ReviewFinding` and Correction records, idempotently. Existing plain-text reviews still import as before. Nothing is invented.

## Decisions that apply

- **D19**: repository fallback keeps `## Orchestrator review` with optional `### Findings` (F01…) and `### Corrections` (C01…).
- **D06, plan §6.5**: imported records carry provenance `imported` and a repo-relative `sourceRef`; a report that cannot be tied to an Execution is staged, never given a fabricated Execution.

## Context

- Parser: `parsePlanningFolder(files)` in `sdk/src/planning-folder.ts` (Phase 07a) returns reports with front matter and body. Importer: `delivery.plan-import.ts` (07b) with item kinds `plan | phase | brief | decision | report | execution`. Read both before editing and use their real names.
- Line formats are in `guidance/reviews.md` §"Review section of a report". Example:

```markdown
## Orchestrator review (attempt 1)

Verdict: accepted with fixes
### Findings
F01 — Tool-count assertions out of date · minor · missing-test · cause: implementation
Evidence: mcp/src/server.test.ts
Required fix: update counts.
### Corrections
C01 — addresses F01 · Sonnet low · status verified
```

- Review storage and service: `submitExecutionReview` (17b), `createCorrection` and `updateFinding` (17c).
- Verdict mapping: `accepted` and `accepted with fixes` → `accepted`; `needs continuation` and `changes requested` → `changes_requested`; `blocked` → `blocked`; anything else → `inconclusive`.
- Severity words: `critical|major|minor|suggestion`. Categories: use the eleven categories (a hyphenated lower-case match; unknown words → `maintainability` plus a problem line). `cause:` words as in the schema; missing → `unknown`.

- Optional lines (D20), read when present under a finding or correction: `Source execution:`, `Correction task:`, `Corrective attempt:`, `Revision:`, `Expected:`, `Related report:`, `Verification:`. `Revision:` becomes `revision` evidence; `Expected:` is appended to the finding description under `Expected:`; `Source execution:` and `Corrective attempt:` are resolved to Execution ids by `sourceRef` or id.
- Unresolvable or ambiguous identity (two candidate Executions, an unknown task): stage the item with a problem line; never pick one.

## Scope

You may change only: `sdk/src/planning-folder-review.ts` (new, pure parser) and its test, `sdk/src/planning-folder.ts` (one call that attaches `reviews` to each parsed report), `apps/api/src/modules/delivery/delivery.plan-import.ts` (the report branch, one new kind `review`), `apps/api/src/modules/reviews/**` (an import entry point reusing the service), and tests.

## Steps

1. **Pure parser** `parseOrchestratorReviews(reportBody: string): ParsedReview[]` where `ParsedReview = { attempt: number; verdict: ReviewVerdict; summary: string; findings: ParsedFinding[]; corrections: ParsedCorrection[]; problems: string[] }`. Several `## Orchestrator review (attempt N)` sections in one report produce several reviews. A review without `### Findings` has `findings: []`. `ParsedFinding = { label, title, severity, category, cause, evidence: string[], requiredFix: string }`; `ParsedCorrection = { label, addresses: string[], worker: string, status: 'planned' | 'done' | 'verified' }`. A malformed finding line is skipped and added to `problems`; it never throws.
2. **Importer**: for each parsed review of a report whose Execution is known (imported or existing):
   - call the import entry point with `sourceRef = '<repo-relative report path>#review-<attempt>'`, reviewer left null (`provenance: 'imported'`), `verdict`, `summary`, and findings (`evidence` text lines become `note` evidence unless a line matches a repo path, then `file` evidence);
   - findings in a correction with status `verified` import as status `verified` with a `note` "imported from report"; `done` → `addressed`; `planned` → `open`; no `createCorrection` task is made for imported corrections unless the report has an Issue to attach it to, in which case reuse `createCorrection`;
   - the review is never imported as `accepted` when the parser found an open `critical` or `major` finding; use `changes_requested` and add a problem line instead.
3. A report whose Execution is unknown stays staged as before; its reviews are staged with it, not written.
4. Re-import changes nothing (same `sourceRef`); a changed review body for an existing `sourceRef` is reported as a `conflict` item, not overwritten (append-only reviews).
5. Add item kind `review` to `PlanImportResult.items` with `created | unchanged | staged | conflict`.

## Tests to write

1. Parser: the example above yields one review, one finding (F01, minor, missing-test, implementation), one correction (C01 addresses F01, status verified).
2. Parser: two attempts in one report give two reviews; a report with only `Verdict: accepted` and no subsections gives one review and no findings; a malformed finding line adds a problem and keeps the rest.
3. Parser verdict mapping table (each word above).
4. Importer: this run's own `reports/01d-preference-mcp-report.md` (read it from disk) imports one review with two findings, statuses `verified`; a second import reports `unchanged` for the review.
5. Importer: an open `major` finding with verdict `accepted` imports as `changes_requested` with a problem.
6. Importer: report with unknown Execution stages its reviews; nothing is written.
7. Optional lines: a report with `Source execution:` and `Revision:` imports those onto the finding; an unknown execution reference stages the finding and imports nothing for it; an ambiguous one is listed in `problems`.
8. Old reports without the optional lines import exactly as before.
9. Changed review text on re-import → `conflict`, database unchanged.

## Done when

- `pnpm --filter @876/projects exec vitest run src/planning-folder` passes. Observed.
- `pnpm --filter @876/projects-api exec vitest run` for the touched plan-import and reviews tests passes. Observed.

## Not in this brief

Queries, UI. Exporting reviews back to files (a later Issue).

## Report

`plans/preferences-and-planning-records/reports/17e-review-import-report.md`.
