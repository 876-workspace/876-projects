# Build the Inbox view inside My Work and remove the old pages

Issue: PROJ-878 · Plan: My Work and Inbox overhaul, Phase 5 · Worker: Duet

## Objective

`/my-work/inbox` shows notifications, waiting decisions and captures (D03) with done and snooze (D05). The old `/inbox` and `/notifications` pages are deleted (D12).

## Current code

- Captures: `src/features/projects/components/captures-data.tsx` and `captures-table.tsx`, and `src/app/api/captures`.
- Notifications UI: `src/app/(app)/notifications/_components/notifications-manager`, `src/features/automation/notification-list.tsx`, `src/lib/notification-mappers`, and `src/app/api/notifications`.
- Decision inbox: `src/features/projects/decisions/decision-inbox-view.tsx`.
- Shortcuts: `src/features/projects/shortcuts/registry.ts:148` and `shortcuts-host.tsx:56`. Home destination: `src/lib/personalization/home-destination.ts`.

## Target

1. **Layout**, top to bottom:
   1. filter chips: Needs action, Mentions, Assigned and following, Agents, Captures
   2. the "Decisions waiting on you" group, only when there are any
   3. the "N captures to triage" row, which opens the capture list in place with its existing promote and discard actions
   4. grouped notification rows (D15)
   5. a state dropdown in the title: Inbox, Snoozed, Done
2. **Actions**:
   - opening a row marks it read
   - swipe or the menu marks it done, snoozes it (Later today, Tomorrow, Next week, Pick a date) or undoes
   - mark all done in the current filter, with a confirm
3. **Fill Today's "Needs you"** section with the top 5 needs-action items.
4. **Delete** the old pages and their tests, and move every link and shortcut (D12).

## Adaptive components

Build on the adaptive layer in `src/design-system/adaptive/` (D16; Projects adaptive layer plan, Phase 6):

- **Rows**: `ResourceList` with a `PhoneRowDefinition`; swipe actions come from the vendored `components/ui/phone-list/` swipe row that `ResourceList` uses.
- **Snooze and confirm**: `Overlay` (`overlay/`) with `intent="menu"` for Snooze's choices and `intent="confirm"` for "mark all done"; open them from `PageAction` descriptors (`kind: 'overlay'`).
- **State dropdown**: `ViewHeading` in `PageHeader.Title`; "mark all done" is an overflow descriptor.
- **States**: `EmptyState`, `NoResultsState` and `ErrorState` from `states/`.

## Tests

Filters, grouping counts, done and undo, snooze, the captures row and its in-place list, the decisions group, and that no link to `/inbox` or `/notifications` remains (grep in the test or report).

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
