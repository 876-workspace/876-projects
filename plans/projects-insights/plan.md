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
- D02 Names: statistics, metric, report, insight.
- D03 Open work is decided by workflow category.
- D04 My Work finds agent work through runs, without auto-assigning.
- D05 Failed and unavailable data never shows as zero or empty.
- D06 Workers for this delivery.
- D07 Fleet surfaces and theme tokens stay out of scope.
- D08 What is built now, later, or not at all.

## Phases

- Phase 1. Projects metric registry and batch query (PROJ-305). Codex Sol medium.
- Phase 2. My Work data for assigned, created and agent work (PROJ-303). claude2 Sonnet high. Parallel with Phase 1.
- Phase 3. Insight tiles in the design system (PROJ-306). claude2 Sonnet high. After Phase 1.
- Phase 4. Status view headings on the main lists (PROJ-309). Codex Sol medium, else claude2 Sonnet high. Parallel with Phase 3.
- Phase 5. Project overview on insight tiles (PROJ-307). claude2 Sonnet high. After Phases 1 and 3.
- Phase 6. Home and My Work headline insights (PROJ-308). claude2 Sonnet high. After Phases 1, 2 and 3. Parallel with Phase 5.
- Phase 7. Statistics and insights documentation (PROJ-310). Gemini when quota returns, else Hydrogen or Luna. After merge.

## Later, tracked under the Goal

PROJ-311 Reports Center on the shared report contract · PROJ-312 statistics source for Console · PROJ-313 custom dashboards · PROJ-314 fleet and execution insights · PROJ-315 metric reads in the MCP · PROJ-316 cycle time, lead time and scope history · PROJ-317 next Issue suggestions.

## Risks

- `sdk/src/types.ts` and `src/design-system/theme/tokens.css` are also changed on `feat/delegation-service-defaults` (fleet work). Phase 2 touches only the My Work block of `types.ts`. No phase edits `tokens.css`.
- Codex weekly quota is at 22%. If a Codex phase stops, it moves to claude2 Sonnet high with a partial report.
- hz-main has about 4.7 GB free with another orchestrator's workers running. At most two workers at once, heavy checks through `eight76 heavy`.

## Verification

Each phase: scoped vitest files, `pnpm --filter @876/projects typecheck`, `pnpm --filter @876/projects-api typecheck` and the web `tsc --noEmit` with a 4 GB heap, all through `eight76 heavy`. The orchestrator reviews every diff in full. Before merge: the full `pnpm typecheck`, `pnpm test:web` scoped to changed folders, `pnpm lint` on changed files, and a phone-width screenshot of Home, My Work, a project overview and the Issues list.