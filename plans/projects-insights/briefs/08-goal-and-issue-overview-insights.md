# Rebuild the Goal and Issue overviews on insight tiles

Issue: PROJ-319 · Plan: Projects statistics and insights, Phase 8 · Worker: Gemini Neon high (agy1-3-neon)

## Objective

Goal and Issue detail pages show their numbers the same way as the project overview: a progress tile, a few headline tiles, a needs-attention list and collapsed zero groups.

## Where you work

Beside Phase 7 (flow metrics, server only). You edit only web files listed below and `src/design-system/insights/` additions.

Earlier phases are merged into this branch:
- metrics are in `@876/projects/metrics` (`sdk/src/metrics/`), with the registry in `sdk/src/metrics/registry/`, the server module in `apps/api/src/modules/statistics/` and the SDK resource `projects.metrics`;
- insight components are in `src/design-system/insights/`;
- My Work has `assigned`, `created` and `agentWork` sections.

Read the earlier phase reports in `plans/projects-insights/reports/` only for exact names; the code is the source of truth.

## Facts you need (verified 2026-12-04 unless marked)

- **Goal page:** `src/app/(app)/goals/[goalId]/_components/goal-detail-data.tsx` (loader) and `goal-detail.tsx`. It uses `HatchBar`, `FactList`, `IconTile`, `Section` and `GoalChildList`.
  - Goal progress comes from `goalProgress` in `apps/api/src/modules/work-structure/goal-details.repository.ts:12`.
  - A Goal has `projectId`, `parentGoalId?`, `ownerUserId?`, `targetDate?`.
- **Issue page:** `src/app/(app)/issues/[issueRef]/_components/` (`issue-detail-data.tsx`, `issue-overview.tsx`, `issue-details-rail.tsx`, `issue-implementation-data.tsx`, `issue-delivery-projection-data.tsx`, `issue-sub-issues.test.tsx`).
- **Metrics for a goal scope:** `issues-open`, `issues-in-progress`, `issues-blocked`, `issues-overdue`, `issues-unassigned`, `issues-unestimated`, `issues-completed`, `issues-created`, `goals-open` (project scope only). After Phase 7 also `issue-cycle-time`, `scope-added`, `scope-removed`.
- The project overview (Phase 5, `src/features/projects/overview/`) is the pattern to copy: a progress tile with drill-down, a headline grid, needs attention, a delivery row with zero summaries, and resources behind a dialog.

## Requirements

1. **Goal overview:**
   - a progress tile (`InsightProgress`) from `goalProgress`;
   - a headline grid: Open, In progress, Blocked, Overdue, and Completed in 30 days with its change;
   - when Phase 7 is merged, a Scope change tile (added vs removed in 30 days);
   - child Goals as a compact list with their own progress bars;
   - target date with "N days left" or "N days late" in warning or negative tone;
   - needs attention: blocked and overdue Issues, child Goals at risk.

   One metric batch with a goal scope, failing soft.
2. **Issue overview:** sub-issue progress as an `InsightProgress`; a compact delivery strip:
   - runs and executions for the Issue (active, completed, failed; canceled shown apart, never as failed);
   - verification checks (passed, failed, pending);
   - linked pull requests;
   - all from the data the page already loads.

   All-zero groups use `InsightZeroSummary`. Don't add new API calls for the Issue page unless a number is missing; if one is, list it in the report instead.
3. Keep every existing drill-down and link. No nested cards. Phone: one column, 16px between tiles.
4. Tests: update `goal-detail.test.tsx` and the Issue overview tests for the new tiles, an unavailable metric, and zero summaries.

## Constraints

- Work only in `/root/wt/projects-insights` (branch `feat/projects-insights`; `node_modules` are linked from `/root/projects/876-projects`). If a phase running beside you is named under "Where you work", don't touch its files.
- Before any command, set `PROJECTS_DATABASE_URL` and `PROJECTS_DIRECT_DATABASE_URL` to `postgresql://invalid:invalid@127.0.0.1:9/none`. No `prisma migrate`, `prisma db` or `*-db` test configs.
- Don't edit: `src/features/{fleet,agents,delivery}/**`, `src/app/api/delivery/**`, `apps/api/src/modules/{delivery,agent-sessions,execution-requests}/**`, `apps/api/prisma/**`, `src/design-system/theme/tokens.css`, `sdk/src/resources/{machines,delivery}.ts`, unless this Brief says otherwise. Another orchestrator's fleet work owns them.
- Pre-launch: no compatibility aliases, re-exports, old routes or version fields. Replace and delete.
- No raw colours (a test enforces it). Reuse `src/design-system/insights/` and the dashboard charts.
- Heavy commands only through `eight76 heavy` (for example `eight76 heavy --class check -- pnpm --filter @876/projects typecheck`). Run vitest by path with `--maxWorkers=1`, never the whole suite.
- Don't commit, push, switch branches, stash or reset. The orchestrator reviews and commits.
- If your quota is running out, stop, write the report with what is done and what remains, and leave the tree compiling.

## Out of scope

New metrics, API changes, project overview.

## Verification

Report the real output of each:

- web `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit -p tsconfig.json`
- `npx vitest run "src/app/(app)/goals" "src/app/(app)/issues/[issueRef]" src/design-system/insights --maxWorkers=1`

## Deliverables

Write `plans/projects-insights/reports/08-goal-and-issue-overview-insights.md` (Summary, Changes, Changed files, Verification table, Deviations, Known limitations).

## Continuation (2026-12-04)

An earlier worker ran out of quota partway through this Brief, and its partial changes are already in the working tree. Read them, keep what is right, and finish the Brief. This replaces the Brief's verification rules: don't run typecheck, lint or `eight76 heavy`, because the orchestrator runs those on hostbox. You may run your own test files directly with `node_modules/.bin/vitest run <path>`. Don't commit.
