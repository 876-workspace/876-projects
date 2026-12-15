# Add the My Work attention badge and push for needs-action items

Issue: PROJ-882 · Plan: My Work and Inbox overhaul, Phase 9 · Worker: Duet

## Objective

The bottom-bar My Work icon and the desktop nav show the needs-action count. Needs-action items can send a PWA push that does not duplicate harness notifications (D04).

## Current code

- The bottom bar and nav components under `src/components` or `src/design-system/layout` (find them).
- The PWA service worker, if any (`public/`).
- `GET /notifications/counts` from Phase 3.

## Target

1. **Badge**: the count from `/notifications/counts`, refreshed on focus and resume (PWA resume must refetch; the Live View resume bug must not repeat), and on every Inbox action.
2. **Push**: Web Push subscription stored per user and device, with a settings toggle in `/settings/notifications` per reason group. Only `agent-needs-you`, `agent-failed`, `decision-waiting`, `review-requested` and `mention` can push. The opt-in is off by default. If the app has no push sending capability, build the subscription storage and settings, and file the sender as a known limitation.

## Tests

Count refresh triggers, the push filter by reason, and the settings toggle.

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
