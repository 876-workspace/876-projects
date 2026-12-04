# Add headline insights to Home and My Work

Issue: PROJ-308 · Plan: Projects statistics and insights, Phase 6 · Worker: Gemini Neon high (agy1-3-neon)

## Objective

Home and My Work open with a row of headline insight tiles that read the same metrics, followed by short, compact sections. An empty section takes one line, not a large card. A failed section never reads as "You're clear".

## Where you work

Only in `/root/wt/projects-insights` (branch `feat/projects-insights`; `node_modules` linked). Another worker is changing the project overview (`src/features/projects/overview/**`, `src/app/(app)/projects/[projectId]/**`) at the same time. Don't touch them.

## What you build on (done in earlier phases)

- **Metrics:** `projects.metrics.query(organizationId, { scope, metrics })` from `src/lib/clients/projects.ts`.
  - User scope (`{ type: 'user', id: userId }`): `issues-open`, `issues-in-progress`, `issues-overdue`, `issues-due-soon`, `issues-blocked`, `issues-completed` (flow), `executions-running`.
  - Organization scope: `issues-open`, `issues-blocked`, `issues-overdue`, `projects-active`, `projects-at-risk`, `executions-running`, `executions-failed`.
  - Each result is ok or `unavailable` with a code.
- **My Work data** (`projects.myWork.retrieve(orgId, userId)`):
  - `assigned`, `created` and `agentWork`, each `{ items, totalCount, hasMore }`;
  - `upcomingEvents`, `dueReminders`, `sectionErrors`, `modules { issues, calendar }`;
  - sections render in `src/features/projects/components/my-work-sections.tsx`.

  Read `plans/projects-insights/reports/02-my-work-assigned-created-and-agent-work.md` for the final field names only.
- **Insight components** in `src/design-system/insights/` (`InsightTile`, `InsightValue`, `InsightGrid`, `InsightList`, `InsightZeroSummary`, `metricInsight`). Props are listed in `plans/projects-insights/reports/03-insight-tiles.md`.

## Current code (verified 2026-12-04)

- Home loader: `src/app/(app)/_components/home-data.tsx`. Home UI: `src/features/home/home-dashboard.tsx`:
  - `SummaryStrip` (line 36) shows Mine, Open and Due soon from the home dashboard data, each linking to `/issues`;
  - `MyWork` (line 69) is a section linking to `/issues`;
  - the empty state is "You're clear. Nothing is assigned to you. Browse open work."
- Home also shows an agents card ("Agents", "Active now") and "Recently completed". Those belong to the fleet work (another orchestrator) and to PROJ-263. **Don't change them** or the components they use.
- My Work page: `src/app/(app)/my-work/page.tsx` (`ResourceToolbar` title "My Work", grid `xl:grid-cols-[minmax(0,1fr)_320px]`).

## Requirements

1. **Home headline row.** Replace `SummaryStrip` with an `InsightGrid` of four compact tiles:
   - My open work (user `issues-open`, context "N in progress");
   - Needs attention (user `issues-blocked` + `issues-overdue`; warning tone when > 0; context names which);
   - Due this week (user `issues-due-soon`);
   - Active agents (organization `executions-running`, context "N failed in 7 days" from `executions-failed` with a 7-day window).

   Load them with one metric batch per scope, in parallel with the existing loader, and fail soft. The links go to `/my-work`, `/issues?view=...` and `/agents`.
2. **Home My work section:**
   - its header links to `/my-work`;
   - it shows the first 5 of My Work `assigned`, then `agentWork` when assigned is short, each row with key, title, project key and due or status;
   - empty: one line, "Nothing assigned to you. Your agents' work is on My Work." when `created` or `agentWork` has items, otherwise "Nothing assigned to you.";
   - an error shows the section error, never the empty text;
   - remove the large empty illustration.
3. **My Work headline row.** Above the sections, an `InsightGrid` with Assigned (`assigned.totalCount`), In progress (user `issues-in-progress`), Overdue (user `issues-overdue`, negative tone when > 0) and Agents working (`agentWork.totalCount`). The counts must equal the section totals: use the My Work totals where they exist rather than a second calculation.
4. **My Work layout:**
   - main column: Assigned to me, My agents' work, Created by me or my agents;
   - side column: Upcoming, Reminders;
   - a section with zero items collapses to its heading plus one line;
   - a module that is off shows one line ("Calendar is turned off for this organization.");
   - on phones, one column with the headline row first.
5. **Spacing:**
   - 16px page padding on phones and 12px between tiles;
   - 24px between sections;
   - rows at least 44px tall on phones;
   - no nested cards.
6. **Tests:**
   - update `src/features/home/home-dashboard.test.tsx` and the My Work tests;
   - headline values from fixtures;
   - an unavailable metric shows the unavailable state;
   - a failed My Work section never shows "Nothing assigned";
   - My Work headline counts equal section totals;
   - the agents card and Recently completed still render unchanged.

## Constraints

- Don't edit: `src/features/projects/overview/**`, `src/app/(app)/projects/**`, `src/features/{fleet,agents,delivery}/**`, the Home agents card and Recently completed components, `src/design-system/theme/tokens.css`, `apps/api/**`, `sdk/**`. If an insight component needs a change, make it in `src/design-system/insights/` with a test, and list it in your report.
- No raw colours.
- Heavy commands only through `eight76 heavy`; vitest by path with `--maxWorkers=1`.
- Don't commit, push, switch branches, stash or reset.

## Out of scope

Custom dashboards, Reviewing and Following sections, fleet tiles beyond the active agents count.

## Verification

Report real output for:

- web `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit -p tsconfig.json`
- `npx vitest run src/features/home src/features/projects/components "src/app/(app)/my-work" src/design-system/insights --maxWorkers=1`
- `npx eslint src/features/home "src/app/(app)/my-work" "src/app/(app)/_components"`

## Deliverables

Write `plans/projects-insights/reports/06-home-and-my-work-headline-insights.md` (Summary, Changes, Changed files, Verification table, Deviations, Known limitations).
