# Saved and pinned reports

Issue: PROJ-322 · Plan: Projects statistics and insights, Phase 11 · Brief: `impbrf_01a24278c82a752a9a28c688e745837f`

Status: **final**, with typecheck and lint not run (the Brief's Checks section reserves them for the orchestrator) and no browser check.

## Summary

People can save the report query on screen under a name, personal or shared, pin reports and saved reports, and reopen them from the Reports Center. Opening one puts its query in the URL and runs it again. A saved report is a `SavedView` row with `subjectType: 'report'`; there is no new table or migration.

## Changes

- Contract (`sdk/src/reports/saved.ts`): spec and display schemas, strict validation for writes, lenient reading that drops and names invalid parts.
- Service: report rows are validated on create, update and read (`invalidParts` on the response). They are tenant-scoped rows.
- Visibility: a personal report is visible to its owner. A shared one is visible to an identified user who has the report's modules and permission. Only the owner can update, rename or delete. Sharing still needs `projects.edit`.
- Pins: your own saved report carries `display.pinned`. A built-in report, or another person's shared report, is pinned by a personal row holding only `{ key }`, marked with `display.pinOf`.
- Actor: the SDK saved-views resource now takes `actorUserId` and `actorPermissions`, because the web app's service credential named nobody.
- Web routes: `POST /api/reports/saved`, `PATCH`/`DELETE /api/reports/saved/[viewId]`, `PUT /api/reports/pins`.
- Viewer: Save dialog, saved name as the heading, Update, Save as new, Rename, Delete, pin toggle, dropped-parts notice.
- Center: Pinned and Saved groups, and a pin toggle on each definition-driven report and saved report.

## Changed files

- New: `sdk/src/reports/{saved,saved.test}.ts`, `src/features/reports/saved/**`, `src/app/api/reports/saved/**`, `src/app/api/reports/pins/route.ts`
- SDK: `sdk/src/{coordination.ts,reports/index.ts}`, `sdk/src/resources/{saved-views.ts,coordination.test.ts}`
- API: `apps/api/src/modules/coordination/{saved-views.service,coordination.controller,coordination.schemas,coordination.serializers,coordination.viewer}.ts`, `__tests__/coordination.test.ts`
- Web: `src/features/reports/viewer/{report-viewer,report-viewer-data,report-toolbar,url-state,report-viewer.test}.ts(x)`, `src/features/reports/center/{reports-center,reports-center-data,reports-center.test}.tsx`

## Verification

Database URLs were invalid and `--maxWorkers=1` was set. `node_modules` resolves `@876/projects` to the main checkout, so web and API runs used a temporary Vitest alias to this worktree's `sdk/`; those configs were removed. `/tmp` (tmpfs) was full during the first API run (`ENOSPC`), so later runs used a temporary directory on the root disk.

| Check | Result |
| --- | --- |
| vitest web: `src/features/reports`, `src/app/(app)/reports`, `src/app/api/reports`, `src/app/(app)/layout`, `src/features/initiatives`, `src/features/projects/{portfolio,saved-views,components/projects-data}`, `src/lib/web-server-boundary`, `src/design-system` | Observed: 59 files, 500 passed, 1 failed (below) |
| vitest web, after adding the Save dialog test: `src/features/reports/{viewer,center,saved}` | Observed: 3 files, 26 passed |
| vitest API: coordination, templates, reports, `review-11-route-access` | Observed: 18 files passed, 1 skipped; 287 tests passed, 7 skipped |
| vitest SDK: `src/reports`, `src/resources/{coordination,reports}.test.ts`, `src/coordination.test.ts`, `src/client.test.ts` | Observed: 6 files, 73 passed |
| `prettier --check` on changed code files | Observed: clean |
| `pnpm --filter @876/projects typecheck` | Not run |
| `pnpm --filter @876/projects-api typecheck` | Not run |
| web `tsc --noEmit` | Not run |
| eslint | Not run |
| Browser and phone layout check | Not run |

The failure is `src/design-system/theme/ds-table-hover.test.tsx` ("expected app router to be mounted"). It also fails under the repository's own Vitest config, and this phase did not edit the files in its stack.

## Deviations

- Added a "Show chart" checkbox (URL `chart=hidden`) so `display.view` records a real choice.
- Added Rename and Delete to the viewer, so an owner can use those rights.
- `display` has an optional `pinOf` beyond D09's `{ view, pinned }`.
- A present but empty `x-actor-permissions` header now means no permissions for all coordination routes; before, it meant unrestricted.
- Report rows are hidden from callers that name no user, so the sidebar's saved views and the generic `/api/saved-views` routes do not show them.

## Known limitations

- Pins follow saved-view order (position, then creation). Pinning an older saved report places it by when it was saved, not when it was pinned. There is no reorder control.
- "Compare with the previous period" is not saved.
- The two reports with their own pages (AI delivery overview, What's deployed) cannot be saved or pinned.
- Shared visibility checks modules and permission, not access to the Project in the query; running such a report is still refused by the run endpoint.
- The saved-view list returns at most 200 rows, and pins count towards it.
- A saved report whose definition no longer exists is not listed in the Center, so it cannot be deleted there.

## Found, not fixed

- By reading the code: the existing `/api/saved-views` routes send no acting user, so Project and Issue "Save view" likely fails with "A view needs an owner", and personal views are not listed. Not verified live.
- The coordination routes trust `x-actor-user-id` from any caller holding a service credential. Personal saved reports rely on that same rule.

## Environment

- The 876-projects tools were not available, so `projects_context`, `execution.report` and `projects_session end` were not called. The Brief was read from its file.
- A cleanup command was denied, so two temporary folders may remain: `/root/.cache/p11-tmp` and `/tmp/p11-base`.
- `sdk/zz-wt.vitest.config.ts` and `mcp/zz-wt.vitest.config.ts` are untracked and were not created by this phase.

## What is left

Run the typechecks and lint, check the viewer and Center in a browser, and review before committing.
