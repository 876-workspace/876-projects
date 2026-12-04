# Projects statistics and insights

Project: PROJ
Issue: PROJ-302
Goal: Projects statistics, insights and reporting

## Summary

876 Projects gets one statistics layer. Metrics are defined in code in the SDK and calculated in a new `statistics` module in the API. The web app renders them with insight tiles in the design system. Home, My Work, the project overview and the main lists move onto that layer. Owner request, 2026-12-04, from phone screenshots of the overview, Home, My Work and list pages.

What exists today (verified 2026-12-04 on `origin/main` `ac9fa124c`):

- Every overview number is computed in its own panel: `src/features/projects/overview/progress-panel.tsx` and `overview-model.ts` read `GET /projects/:id/progress` (`sdk/src/project-progress.ts`, `apps/api/src/modules/projects/project-progress.service.ts`). That contract is good and stays the source for project progress.
- `apps/api/src/modules/metrics/` only reports automation, webhook and import failure rates. Projects has no metric registry, no metric query and no statistics manifest.
- The Console design port (PROJ-242, PR #4) copied the 876 metric contracts into the web app (`src/lib/metrics/definition.ts`, `src/lib/metrics/result.ts`, `src/lib/reports/periods.ts`). It also copied the dashboard charts (`src/design-system/data/dashboard-charts/`: headline, segmented bar, trend, donut, ranked list, grouped bars) and `ViewHeading`. The charts already render `MetricResult`. Nothing on the server produces one.
- My Work reads `assigneeUserId` only (`apps/api/src/modules/calendar/calendar.repository.ts:156`). Agent-created Issues get no assignee and no creator user (`apps/api/src/modules/issues/issues.service.ts:837-838`), so the owner's My Work is empty. It decides "open" from hard-coded status strings.
- Issues, Goals, Initiatives and Plans lists put status filters on the page (`issue-filter-bar.tsx`, `goal-filter-bar.tsx`, `initiative-filter-bar.tsx`, `plan-filter-bar.tsx`).
- Issues record `startedAt`, `completedAt`, `canceledAt`, and every status change is an `IssueEvent` (`status-changed`, `closed`, `reopened`). Flow metrics need no new history capture.

How this follows the 876 standard: Invoice and Console use code-defined metric and report definitions owned by the service that holds the data (876 PRs #638 and #927, rule `.agents/rules/reporting.md` in the 876 repo). Projects keeps its own copy of that contract shape and does not import 876 packages. Console reaches Projects statistics later through the hosted adapter (PROJ-312).

## Decisions

- D01 Metric contracts live in the Projects SDK, calculated by the API statistics module.
- D02 Names: statistics, metric, report, insight, dashboard.
- D03 Open work is decided by workflow category.
- D04 My Work finds agent work through runs, without auto-assigning.
- D05 Failed and unavailable data never shows as zero or empty.
- D06 Workers: Gemini Neon high drives Phases 3–17; Phases 1–2 were already running on claude2 Sonnet high.
- D07 Fleet surfaces and theme tokens stay out of scope.
- D08 What is built in this delivery and what is not.
- D09 Saved reports and dashboards reuse SavedView.
- D10 Reports are code-defined and share metric calculations.
- D11 Fleet insights start after the fleet work merges.
- D12 Console reads Projects through the hosted adapter.
- D13 Suggestions explain themselves and never act.
- D14 Agents read metrics through `projects_read`.
- D15 Flow metrics come from Issue history.

## Phases

| Phase | Issue | Brief | Starts after |
| --- | --- | --- | --- |
| 1 Metric registry and batch query | PROJ-305 | 01 | none |
| 2 My Work assigned, created and agent work | PROJ-303 | 02 | none (parallel with 1) |
| 3 Insight tiles | PROJ-306 | 03 | 1 |
| 4 Status view headings on the main lists | PROJ-309 | 04 | 1 (parallel with 3) |
| 5 Project overview on insight tiles | PROJ-307 | 05 | 1, 3 |
| 6 Home and My Work headline insights | PROJ-308 | 06 | 2, 3 (parallel with 5) |
| 7 Flow metrics | PROJ-316 | 07 | 1 |
| 8 Goal and Issue overviews | PROJ-319 | 08 | 3, 5 (parallel with 7) |
| 9 Report contract and run endpoint | PROJ-320 | 09 | 7 |
| 10 Reports Center and viewer | PROJ-321 | 10 | 9 |
| 11 Saved and pinned reports | PROJ-322 | 11 | 10 |
| 12 MCP metric reads | PROJ-315 | 12 | 1 (parallel with any web-only phase) |
| 13 Next Issue suggestions | PROJ-317 | 13 | 5, 6, 8 |
| 14 Custom dashboards | PROJ-313 | 14 | 7–13 |
| 15 Fleet and execution insights | PROJ-314 | 15 | 14 and the fleet branch merged (D11) |
| 16 Console statistics source | PROJ-312 | 16 | 7 |
| 17 Documentation | PROJ-310 | 17 | all code phases |

Phases 9, 10 and 11 are tasks under PROJ-311 (Reports Center). Workers: Gemini Neon high on agy1, agy2 or agy3 (never agy4-neon); fallback claude2 or claude3 Sonnet high. At most two workers of this plan at once, on disjoint files.

## Risks

- `sdk/src/types.ts` and `src/design-system/theme/tokens.css` are also changed on `feat/delegation-service-defaults` (fleet work). Phase 2 touches only the My Work block of `types.ts`. No phase edits `tokens.css`.
- Gemini quota can run out mid-phase. The worker writes a partial report and the phase continues on another agy account or on claude2/claude3 Sonnet high.
- Phase 15 depends on another orchestrator's branch. If it hasn't merged when Phase 14 ends, close the plan without Phase 15 and leave PROJ-314 open.
- hz-main has about 4.7 GB free with another orchestrator's workers running. At most two workers at once, heavy checks through `eight76 heavy`.

## Verification

Each phase: scoped vitest files, `pnpm --filter @876/projects typecheck`, `pnpm --filter @876/projects-api typecheck` and the web `tsc --noEmit` with a 4 GB heap, all through `eight76 heavy`. The orchestrator reviews every diff in full. Before merge: the full `pnpm typecheck`, `pnpm test:web` scoped to changed folders, `pnpm lint` on changed files, and a phone-width screenshot of Home, My Work, a project overview and the Issues list.