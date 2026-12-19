# Let each person arrange the Today view with sections and insights

Issue: PROJ-880 · Plan: My Work and Inbox overhaul, Phase 7 · Worker: Duet

## Objective

A person can add, remove, move and resize blocks on Today: My Work sections and insight tiles from the existing catalog. This follows D09.

## Current code

- `sdk/src/dashboards.ts` (tile schema, catalog checks, lenient reader).
- `apps/api/src/modules/coordination/saved-views.service.ts` (`checkDashboardView`).
- `src/features/insights/**` (catalog, renderers, edit operations, catalog sheet).
- `/dashboards` pages. Invoice's equivalent for reference: INV-479, in `/root/projects/876/apps/invoice` dashboards (read only).

## Target

1. **SDK**: `sdk/src/my-work-layout.ts`. A block is `{ id, type: 'section', section }` or `{ id, type: 'insight', tile }`, reusing the dashboard tile schema. Add the default layout and the validator.
2. **Saved view**: `subjectType = 'my-work'`, personal, one per user. Create it on first save. "Reset to default" deletes it.
3. **Today view**: render from the saved layout, falling back to the default. Invalid blocks are dropped and listed in a small notice in edit mode.
4. **Edit mode**: reuse the dashboard editor operations and catalog sheet. Add a "Sections" group to the sheet, and allow drag and drop on desktop if the editor supports it.
5. **Example in the Brief's spirit**: a contractor removes "Completed today" and adds "Project completion" and "Issues due soon" insights.

## Adaptive components

Build on the adaptive layer in `src/design-system/adaptive/` (D16; Projects adaptive layer plan, Phase 6):

- **Edit mode**: Edit, Reset to default and Done are `PageAction` descriptors in `PageHeader.Actions`; Reset opens an `Overlay` with `intent="confirm"`.
- **Catalog sheet**: `Overlay` with `intent="picker"` (a sheet on phones, a dialog on desktop), not a one-off bottom sheet.
- **Size decisions**: whether drag and drop is offered follows `useSizeClass()` (`environment/`).

## Tests

Validator, default fallback, reset, a dropped block, and the edit operations on section blocks.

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
