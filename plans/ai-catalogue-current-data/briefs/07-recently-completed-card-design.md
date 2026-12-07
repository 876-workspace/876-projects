# Redesign the Recently completed card on the home page

Issue: PROJ-700 · Plan: Current AI catalogue data, Phase 7 · Worker: Gemini Neon high

Owner, 2026-12-07 (approved): the Recently completed section is too dense, worst on phones. Runs after Phase 6 (Issue summary), on the same files.

## Where you work

Main checkout `/root/projects/876-projects`, branch `fix/ai-catalogue-current-data`. Never `git checkout/switch/stash/reset/clean/commit`. Only `src/features/home/**` and its tests.

## Current code

`src/features/home/home-dashboard.tsx` around line 425 (`RecentWork`): each row shows `issueIdentifier · title` (truncated), a summary paragraph, `RecentWorkMeta` (harness, model, person, changed path count) and a full changed-paths line, with the time on the right.

## Target row (top to bottom)

1. Title line: Issue title, up to two lines (`line-clamp-2`), never cut to one line on phones. The time ("8h ago") stays on the right.
2. Issue summary from Phase 6, one line, muted.
3. One meta line, small and muted: Issue key · person avatar · model icon (harness icon only when there is no model) · time-relative already shown, so no repeat. No text labels like "Antigravity", "Gemini 4 Neon": icons with a tooltip/`aria-label`.
4. Remove the changed-paths line and the "N changed paths" count from the card. They stay on the report page.

Other rules: rows tap through as today; show at most 5 rows; keep the existing design-system tokens and `Card`/`Section`; spacing `py-3`, no dividers heavier than today; a row must fit in about 3 lines at 390 px wide. Empty state unchanged.

## Tests

Update the home dashboard render test: no changed paths rendered, title clamps to two lines, meta line has icon labels.

## Done when

`pnpm vitest run src/features/home` passes, and the report includes a screenshot at 390 px wide (Playwright against the dev server if it is running; otherwise describe the row markup).
