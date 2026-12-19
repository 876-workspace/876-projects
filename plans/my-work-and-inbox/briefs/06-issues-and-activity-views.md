# Build the Issues and Activity views and the shared section components

Issue: PROJ-879 · Plan: My Work and Inbox overhaul, Phase 6 · Worker: Duet

## Objective

`/my-work/issues` lists my Issues by relation. `/my-work/activity` shows what I and my agents did, by day. Home and My Work share these components with a scope (D11).

## Current code

- Issue list components and saved views under `src/features/issues/`.
- Home recently-completed work (`plans/home-recently-completed-feed`), and the activity read model (`ListActivityQuery` in `sdk/src/types.ts`).
- Followers from the collaboration module.

## Target

1. **Issues view**: the title dropdown offers Assigned, Created by me or my agents, Following and Delegated. It reuses the existing Issue list and filters, with two-line rows on the phone.
2. **Activity view**: days as sticky headers. Each item is an Issue completed, an Issue created, a comment, a status change, or an agent Run finished, failed or opened. Agent items name the agent and "for you". Time logged is included when the time module is on. It pages with a cursor.
3. **Shared components**: move the Home recently-completed and activity components to `src/features/work-feed/` (or the existing shared folder, if there is one) with a `scope` prop. Home keeps `organization`. Delete the old copies.

## Adaptive components

Build on the adaptive layer in `src/design-system/adaptive/` (D16; Projects adaptive layer plan, Phase 6):

- **Issues view**: the existing Issue list header is `PageHeader` with `ViewHeading`; the two-line phone rows are the Issue list's `PhoneRowDefinition` on `ResourceList`.
- **Activity view**: `ResourceList` rows; `ResourceList` has no grouping, so the sticky day headers are this phase's own, inside the list's content. States from `states/` (`EmptyState`, `ErrorState`).
- **Size decisions**: `useSizeClass()` (`environment/`), never `useIsMobile`.

## Tests

Relation filters, the activity grouping by day, agent attribution, and Home rendering through the shared component.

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
