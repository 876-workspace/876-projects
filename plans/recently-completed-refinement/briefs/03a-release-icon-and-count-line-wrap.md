# Release icon and count line wrap

Plan: Recently completed card that leads with the work, Phase 3a. Child of Phase 3. Found in the orchestrator's 390 px screenshots after Phase 3.

## Objective

Release rows use the same icon as release pages, and the count line never separates a number from its word when it wraps.

## Scope

Edit only `src/features/home/recently-completed-row.tsx`, `src/features/home/recently-completed-card.tsx`, their tests in `src/features/home/`, and the report file. Do not commit.

## Current code

- `recently-completed-row.tsx` around line 218: `const Icon = row.type === 'goal' ? RectangleStackIcon : ArchiveBoxIcon`. The goal icon matches the Goals navigation (`goals: RectangleStackIcon`) and stays. Release pages use `TagIcon` (`src/features/projects/releases/release-detail-view.tsx`).
- `recently-completed-card.tsx` builds the count line, for example "119 issues completed in the last 24 hours · 1 goal · 1 release". At 390 px it wraps as "… · 1 goal · 1" / "release".

## Requirements

1. Release rows use `TagIcon` instead of `ArchiveBoxIcon`; remove the unused import.
2. In the count line, join each number to its word with a non-breaking space (`\u00a0`) for every part ("119 issues", "1 goal", "2 releases"), and keep each " · part" segment from splitting inside itself (wrap each part in a `whitespace-nowrap` span, or use non-breaking spaces throughout the part). The line may still wrap between parts.
3. When issues are 0 but goals or releases are not, drop the "0 issues completed" part and read "Completed in the last 24 hours · 1 goal" (or "… 7 days").
4. Update the card tests for these three cases.

## Verification

`pnpm exec vitest run src/features/home`. Report the command and result.

## Deliverables

The code above and `plans/recently-completed-refinement/reports/03a-release-icon-and-count-line-wrap.md` with Summary, Changed files and Verification.
