# Report: Personal dashboards from an insight catalog

## Summary

A person can build dashboards from a catalog of 17 insights, mark one as Home, and edit tiles (add, remove, move up and down, size, scope, period). A dashboard is a `SavedView` with `subjectType = 'dashboard'` (Decision D09); no new table. Home shows the chosen dashboard and otherwise keeps the default Home. Typecheck and lint were not run by this worker; the orchestrator runs them.

## Changes

- SDK `sdk/src/dashboards.ts`: the insight specs (key, name, description, category, scopes, default size, sizes, periods), tile and display Zod schemas, tile checking against the catalog, and a lenient reader that drops tiles that no longer validate and names them.
- Saved-views service: `checkDashboardView` validates dashboards on create and update (tenant-wide, personal, only the owner reads or changes one), choosing a Home clears the owner's other Home, and reads present dropped tiles as `invalidParts`. The SDK saved-views resource passes the acting user.
- `src/features/insights/`: catalog with render, requests and preview sample per insight; renderers on the existing insight components; one metric batch per scope (`planMetricBatches`); loaders; edit operations; dashboards list; dashboard view with Edit mode, tile menu and a searchable catalog sheet.
- Pages `/dashboards` and `/dashboards/[dashboardId]`, with API routes under `src/app/api/dashboards/`.
- Home (`home-data.tsx`) shows the chosen dashboard with an "Edit dashboard" link; no dashboard, or a failed read, keeps the default Home.

## Changed files

See `git status`: `sdk/src/dashboards.ts`, `sdk/src/dashboards.test.ts`, `sdk/src/resources/saved-views.ts`, `apps/api/src/modules/coordination/saved-views.service.ts`, `src/features/insights/**`, `src/app/(app)/dashboards/**`, `src/app/api/dashboards/**`, `src/app/(app)/_components/home-data.tsx` and its test.

## Verification

| Check | Result |
| --- | --- |
| `sdk` `vitest run src/dashboards.test.ts` | 7 passed (validation, unknown key, wrong scope, period, duplicate ids, lenient read, catalog shape) |
| `src/features/insights` tests | 6 passed (catalog complete, batching by scope, edit operations) |
| `home-data.test.tsx`, `src/features/home` | 13 passed, including fallback to default Home |
| `pnpm --filter @876/projects typecheck`, web `tsc --noEmit` | Not run (orchestrator runs them on hostbox) |

Web tests resolve `@876/projects/*` through the linked main checkout's `sdk`, which lacks `./metrics`; I ran them with a temporary config aliasing the package exports to this worktree's `sdk/src`, then deleted it.

## Deviations

- Saved-views service changes sit in the same working-tree diff as the saved-report changes from earlier phases.
- Scope types are organization, user, project, goal and team; the `user` scope has no id and means the viewer.

## Known limitations

- No test for the saved-views service dashboard branch or for rendering the dashboard UI components; Edit mode is covered through the pure edit operations only.
- A Home test for the chosen-dashboard path is not included; only the fallback is tested.
- No drag-and-drop, shared dashboards or sharing links (out of scope).
