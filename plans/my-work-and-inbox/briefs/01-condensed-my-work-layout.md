# Condense the My Work page layout

Issue: PROJ-874 · Plan: My Work and Inbox overhaul, Phase 1 · Worker: Duet

## Objective

My Work fits on one phone screen and stops showing empty or turned-off sections. This phase changes only the layout and adds no schema. It follows D13 and D15.

## Current code (verified 2026-12-15, `8b3cb440a`)

- `src/app/(app)/my-work/page.tsx` renders the parts in this order:
  - `MyWorkHeadline`
  - `MyWorkNextIssues`
  - `MyWorkSection` titled Assigned to me, My teams’ Issues, Assigned Goals and My agents' work
  - a right column with Upcoming events and Reminders
- `src/features/projects/components/my-work-sections.tsx`:
  - `EmptySection` (line 48) renders a muted sentence for every empty section.
  - `MyWorkHeadline` (line 342) renders four `HeadlineTile`s.
  - `MyWorkGoals` prints "Goals are turned off for this organization." when the module is off.
- `NextIssuesTile` (`src/features/projects/components/next-issues-tile.tsx`) prints "No dependencies to resolve." in a full card.

## Target

1. **Headline**: replace the four tiles with a chip row component (`MyWorkSummaryChips`). Each chip is a link to the filtered Issues list. Chips with a zero count are hidden. Keep the metric source (`loadHeadlineMetrics`).
2. **Hidden sections**: when a section has no items, or its module is off, render nothing. That covers the Next Issues tile when it has no suggestion, the Goals section when Goals are off, and Team Issues when there are none.
3. **Empty page**: when every section is empty, render one `MyWorkClear` message.
4. **Rows**: change the Issue row in `my-work-sections.tsx` (around line 150) to the two-line row in D15. Use `ResourceList` with a `PhoneRowDefinition` (see Adaptive components).
5. **Section header**: count plus "See all" (link to the filtered Issues list), and at most 5 rows.

| Section state | Render |
| --- | --- |
| items > 0 | header, rows, "See all" if more than 5 |
| items = 0 | nothing |
| module off | nothing |
| load error | `Callout` tone negative, never "0" |

## Adaptive components

Build on the adaptive layer in `src/design-system/adaptive/` (D16; Projects adaptive layer plan, Phase 6):

- **Header**: `PageHeader` (`page-header/`) with the page's actions as `PageAction` descriptors; phones show them in the top bar's actions capsule. `/my-work` is a root list in `shell/projects-top-bars.ts`.
- **Rows**: the two-line row is `ResourceList` (`resource-list/`) with a `PhoneRowDefinition`; for rows the server loads in full, use `heldRows` (`resource-list/held-rows.ts`). There is no separate phone list component to build.
- **Empty, error and loading states**: `states/` (`EmptyState`, `ErrorState`), not one-off markup.
- **Size decisions**: `useSizeClass()` or a container query (`environment/`); `useIsMobile` and paired `md:hidden` trees are gone.

## Tests

- `my-work-sections.test.tsx`: hidden empty sections, the hidden Goals section when Goals are off, the error callout, the five-row cap, chips that hide at zero.
- Page test for the all-empty message.

## Constraints

- Work on branch `feat/my-work-and-inbox` (stacked phase branch `feat/my-work-and-inbox-<phase-slug>`), one PR into `feat/my-work-and-inbox`. Do the work yourself; never delegate to Claude Code or another agent.
- Read `plan.md` and every Decision in `decisions/` first. Decisions win over this Brief if they disagree; say so in the report.
- pnpm only. Pre-launch: no compatibility aliases, re-exports, deprecated routes or version fields.
- Search for an existing owner before adding a helper, component or contract.
- Prisma changes are additive only (dev and prod share one database).
- Conventional commits. No AI attribution trailers.

## Verification

Run and paste real output:

- the vitest files you added or changed, by path
- `pnpm --filter @876/projects typecheck`
- `pnpm --filter @876/projects-api typecheck`
- `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit -p tsconfig.json`
- `pnpm lint` on the changed files

UI phases also attach 390 px and 1440 px screenshots, light and dark, of every changed page.

## Deliverables

`plans/my-work-and-inbox/reports/<this brief file name>`, with these sections:

- Summary
- Changes
- Changed files
- Verification table
- Deviations
- Known limitations
