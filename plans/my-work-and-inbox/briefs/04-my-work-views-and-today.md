# Build the My Work views and the Today view

Issue: PROJ-877 · Plan: My Work and Inbox overhaul, Phase 4 · Worker: Duet

## Objective

My Work has the four-view switcher (D01, D02) and a Today view built from the Phase 2 sections in the D06 order, with the D15 design.

## Current code

- `src/app/(app)/my-work/page.tsx` after Phase 1.
- `ViewHeading` and `resolveListView` (see `src/app/(app)/inbox/page.tsx` for usage).
- Adaptive components in `src/design-system/`.

## Target

1. **Routes**:
   - `/my-work` (Today)
   - `/my-work/inbox`, `/my-work/issues` and `/my-work/activity`, as placeholders until Phases 5 and 6 fill them; each renders a skeleton
   - a shared `layout.tsx` with the toolbar and switcher
2. **Switcher**: the title dropdown on the phone and tabs at `md` and up. Preference key `my-work.view`.
3. **Today sections** in this order:
   1. Needs you (count link to the Inbox until Phase 5)
   2. In progress
   3. Delegated, with agentState badges (D07, D15)
   4. Due
   5. Agenda
   6. Completed today

   The summary chips go on top.
4. **Rendering rules**: section states are handled as in Phase 1, and every section has a content-shaped skeleton.

## Adaptive components

Build on the adaptive layer in `src/design-system/adaptive/` (D16; Projects adaptive layer plan, Phase 6):

- **Layout header**: `PageHeader` with a `ViewHeading` title (the phone's title dropdown) and `PageHeader.Controls` for the view tabs at medium and expanded; actions are `PageAction` descriptors.
- **Top bar**: `/my-work` is a root list and its views are pushed lists in `shell/projects-top-bars.ts`; add `/my-work/inbox`, `/my-work/issues` and `/my-work/activity` there and to its test.
- **Sections**: `ResourceList` rows with `PhoneRowDefinition`s; section states from `states/` (`EmptyState`, `ErrorState`); skeletons stay content-shaped as in Phase 1.
- **Size decisions**: `useSizeClass()` (`environment/`), never `useIsMobile`.

## Tests

Switcher preference, section order, hidden states, and the badge for each agentState.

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
