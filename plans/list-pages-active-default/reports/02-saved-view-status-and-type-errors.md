# Saved view status precedence and web type errors

Issue: PROJ-664 · Brief: `impbrf_01a24e15c0d07074999a0af11175caf6` · Execution: `agex_01a24e15c0d174b5b48066730d097722`

## Summary

Completed both corrective changes in the `list-pages-active-default` worktree:
1. Updated the project work page (`/projects/[projectId]/issues`) and `saved-views` helpers so saved and system views control their own status filter unless an explicit `?status=` parameter is present, view links drop `status` (keeping `team` and `priority`), status links drop `view` and `cursor` (keeping `team` and `priority` and always setting `status`), and `/issues` reuses `ISSUE_STATUS_VIEWS` and `resolveIssueStatusIds` from `src/features/projects/issue-status-views.ts` with no behaviour change.
2. Fixed all four web type errors (`RecordTableRow` `onFocus` prop type, `GoalListData` `summary ?? null`, `record-list.test.tsx` `CustomModuleRecord`/`CustomModuleStatus` fixtures, and `home-dashboard.test.tsx` `AgentSession` fixtures) without `any`, `ts-ignore`, or runtime behaviour regressions.

## Changes

### A. Project work page status/view precedence and `/issues` shared helper

- `src/app/(app)/projects/[projectId]/issues/page.tsx`:
  - Normalized `explicitStatus = search.status || undefined` and `currentView = search.view || 'all'` (`hasView = currentView !== 'all'`).
  - Passed `statusIds = hasView && !explicitStatus ? undefined : resolveIssueStatusIds(statusView.value, stateOptions.scopedStates)`, so `?view=V` without `?status=` sends no `statusIds` (letting the view's own filter decide, even when a cookie status preference exists), while no-view, `?status=X`, and `?view=V&status=X` send the resolved `statusIds`.
  - Dropped `status` when building `SavedViewsRail` sections via `buildProjectIssueViewSections` while keeping `team` and `priority`.
  - Kept `view`, `status`, `team`, and `priority` in `paginationHref`.
- `src/features/projects/saved-views/work-filter.ts`:
  - Removed `status` from `buildProjectIssueViewSections` options so every system and saved view link keeps only `team` and `priority`.
- `src/features/projects/saved-views/project-work-tabs.tsx`:
  - Built explicit `href` values for each `ISSUE_STATUS_VIEWS` heading option using `buildProjectIssuesHref(projectId, 'all', { status: view.value, teamId: selectedTeamId, priority: selectedPriority })`, dropping `view` and `cursor`, keeping `team` and `priority`, and always setting `status`.
  - Dropped `status` from `buildProjectIssueViewSections` calls for heading view items while keeping `currentView` and `explicitStatus` on Team/Priority filter changes and chip removals (`buildHref`).
  - Set `ViewHeading` `value` using `!explicitStatus ? (selectedView ?? statusValue) : statusValue`.
- `src/app/(app)/issues/(list)/page.tsx`:
  - Removed the duplicate local `ISSUE_STATUS_VIEWS` array and inline `statusIds` filter, importing `ISSUE_STATUS_VIEWS` and `resolveIssueStatusIds` from `@/features/projects/issue-status-views`.
- Tests (`src/app/(app)/projects/[projectId]/issues/page.test.tsx`, `src/features/projects/saved-views/project-work-tabs.test.tsx`, `src/features/projects/saved-views/work-filter.test.ts`):
  - Added coverage for all four URL/status/heading rows (default and preferred status, `?status=X`, `?view=V` without status, `?view=V&status=X`), both link rules (view links drop `status`; status links drop `view` and `cursor` and always set `status`), and filter/paging preservation.

### B. Four web type errors

- `src/components/patterns/record-table-row.tsx`:
  - Updated `onFocus` prop type from `() => void` to `FocusEventHandler<HTMLTableRowElement>` so `restRowProps` spread from `src/design-system/data/data-table.tsx` (`React.HTMLAttributes<HTMLTableRowElement>`) and zero-argument row focus handlers are both accepted and forwarded to `<TableRow onFocus={onFocus} />`.
- `src/features/projects/components/goal-list-data.tsx`:
  - Passed `summary: goal.summary ?? null` to match `GoalListRow.summary: string | null`.
- `src/features/projects/components/record-list.test.tsx`:
  - Typed `statuses` as `CustomModuleStatus[]` (added `position: 0`) and `records` as `CustomModuleRecord[]` (added `object: 'projects.custom-module-record'`, `moduleId: 'mod_1'`, `projectId: null`, `createdAt: 1_700_000_000`) from `src/features/custom-modules/types.ts`.
- `src/features/home/home-dashboard.test.tsx`:
  - Typed `liveSession` to return `AgentSession` from `@876/projects/contracts`, supplying all required contract fields (`rootId`, `parentId`, `depth`, `issueKey`, `goalId`, `stage`, `executionStatus`, `state`, `outcome`, `identity`, `taskCounts`, `currentTask`, ISO `startedAt`/`lastActivityAt`, `endedAt`).

## Changed files

- `src/app/(app)/issues/(list)/page.tsx`
- `src/app/(app)/projects/[projectId]/issues/page.tsx`
- `src/app/(app)/projects/[projectId]/issues/page.test.tsx`
- `src/components/patterns/record-table-row.tsx`
- `src/features/home/home-dashboard.test.tsx`
- `src/features/projects/components/goal-list-data.tsx`
- `src/features/projects/components/record-list.test.tsx`
- `src/features/projects/saved-views/project-work-tabs.tsx`
- `src/features/projects/saved-views/project-work-tabs.test.tsx`
- `src/features/projects/saved-views/work-filter.ts`
- `src/features/projects/saved-views/work-filter.test.ts`
- `plans/list-pages-active-default/reports/02-saved-view-status-and-type-errors.md`

## Verification

| Check | Command | Result | Status |
| --- | --- | --- | --- |
| Scoped Vitest suite | `npx vitest run --config vitest.config.ts --maxWorkers=1 "src/app/(app)/projects/[projectId]/issues/page.test.tsx" "src/features/projects/saved-views/project-work-tabs.test.tsx" "src/features/projects/saved-views/work-filter.test.ts" "src/features/projects/issue-status-views.test.ts" "src/app/(app)/issues/(list)/page.test.tsx" "src/design-system/data/data-table.test.tsx" "src/features/projects/components/goal-list-data.test.tsx" "src/features/projects/components/record-list.test.tsx" "src/features/home/home-dashboard.test.tsx"` | 9 test files passed, 58 tests passed (exit 0) | Observed |
| Prettier on changed files | `npx prettier --write <11 changed code/test files>` | Formatted cleanly (exit 0) | Observed |
| ESLint on changed files | `npx eslint <11 changed code/test files>` | 0 errors, 0 warnings (exit 0) | Observed |
| Repository-wide typecheck / build | — | Skipped per Brief instructions (memory is tight; contract types checked directly) | Not run |

## Deviations

None. All changes stayed within the files and rules specified in the Brief; no repository-wide typecheck or build was run, and no commits, pushes, or branch switches were performed.
