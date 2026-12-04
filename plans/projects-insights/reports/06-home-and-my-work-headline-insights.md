# Home and My Work headline insights

## Summary

Home and My Work now open with a row of four insight tiles. Home's My work section is compact. My Work sections collapse to a heading and one line when empty. The code is complete and uncommitted. The final typecheck, lint and test runs were not run (see Verification).

## Changes

- Home headline row (`HomeHeadline`) replaces `SummaryStrip`:
  - My open work (user `issues-open`, "N in progress").
  - Needs attention (user `issues-blocked` + `issues-overdue`, warning tone above 0, context names which).
  - Due this week (user `issues-due-soon`).
  - Active agents (organization `executions-running`, "N failed in 7 days" from `executions-failed` with a `last-7-days` window).
- `HomeData` loads My Work and three metric batches (user, organization, organization 7-day) in parallel with the dashboard loader. Metric failures fail soft into unavailable tiles.
- Home My work section: first 5 assigned items, then agent work if short. Each row has key, title, project key and due date or status. The header links to `/my-work`. Empty is one line, with the agents wording when `created` or `agentWork` has items. A load error, a section error or Issues being off never shows the empty text. The large empty illustration is gone.
- My Work headline row (`MyWorkHeadline`): Assigned and Agents working use the section `totalCount` values. In progress and Overdue (negative tone above 0) read user metrics. An error shows the unavailable state, not 0.
- My Work layout: sections have no cards (`MyWorkSection`). The main column holds Assigned, My agents' work, then Created. The side column holds Upcoming events and Reminders. Empty sections and turned-off modules are one line. Rows are at least 44px on phones. Sections are 24px apart, and tiles are 12px apart (the `InsightGrid` default). Home's grid gap is now 24px.
- Shared helpers: `headline-metrics.ts` (client-safe types and lookups), `load-headline-metrics.ts` (server loader), `headline-tile.tsx` (tile plus count and sum helpers).
- Tests: Home headline values, an unavailable metric, the section rows, the empty-text variants, a failed section never showing "Nothing assigned", My Work headline counts equal to section totals, and the loader's metric batches. The agents card and Recently completed are untouched, and their existing tests are kept.

## Changed files

- `src/features/home/home-dashboard.tsx`, `home-dashboard.test.tsx`
- `src/app/(app)/_components/home-data.tsx`, `home-data.test.tsx`
- `src/app/(app)/my-work/page.tsx`
- `src/features/projects/components/my-work-sections.tsx`, `my-work-sections.test.tsx`
- New: `src/features/projects/components/headline-tile.tsx`, `src/features/projects/headline-metrics.ts`, `src/features/projects/load-headline-metrics.ts`
- No change to `src/design-system/insights/`.

## Verification

| Check | Result |
| --- | --- |
| vitest (home, projects/components, my-work, `_components`, insights), run before the final test edits | 494 passed, 4 failed. The failures were a `/failed/` text query matching the new tile and `home-data.test.tsx` lacking `myWork` and `metrics` mocks. Both are fixed in the tests. |
| vitest rerun after the fixes | Not run (coordinator stopped the queue). |
| tsc `--noEmit` | Not run. |
| eslint | Not run. |

The vitest run used a temporary alias for `@876/projects/metrics`, because the linked SDK lacks that export. I deleted the temporary config afterwards.

## Deviations

- The brief links tiles to `/issues?view=...`. Only `mine` and `created` views exist, so the tiles link to `/issues?view=mine`, and My open work links to `/my-work`.
- Prettier was run over `src/features/projects/components` and other `src/features/projects` files by mistake. Formatting-only changes on files outside this scope were reverted after checking each against a formatted HEAD copy. I did not re-check those files after another worker's later edits.

## Known limitations

- The tests have not been rerun since the last test edits.
- No browser check at 360px.
- Without delivery permission, the Active agents tile shows the unavailable state.
