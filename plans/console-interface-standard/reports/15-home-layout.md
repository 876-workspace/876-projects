# Report: Personal Home layout and project overview tiles

Phase 15. Brief: `briefs/15-home-layout.md`.

## Summary

Home and the project overview are now ordered tiles that a person can customize: add, remove, resize, reorder by drag or keyboard, then Save, Cancel or Reset to default. `settings.edit` can set the organization's default. The API checks each tile. The old Dashboard settings page is gone, with a dry-run script that moves its widget choices into layouts. Nothing was run against a live database and nothing was deployed.

## Changes

- New API route `/v1/organizations/:org/dashboard-layouts/:surface` (`home`, `project-overview`) with SDK resource `dashboardLayouts` and the tile catalog in `sdk/src/dashboard-layouts.ts`.
- Saving a tile the person may not have returns 403. A saved tile that stops being allowed is left out of the answer and kept in place when they save again.
- Layouts are stored in the existing preference table under `dashboards.layout.*`, with its audit trail. No migration. The preference routes cannot read or write these keys.
- Each Home section reads its own data behind its own boundary. Shared reads happen once, and one poller serves all live tiles.
- The project overview's sections are tiles in the same grid. The header, properties, custom fields and attachments are not tiles.
- "Customize" is in the page menu. Editing is `?customize=1`.
- A chosen saved dashboard still replaces Home. Module widgets from the layout show under it, as widgets did before.
- Removed `/settings/dashboard`, its manager, its navigation entries and the web app's `/api/dashboard-widgets` routes and client. The service API and SDK for widgets stay.
- `scripts/copy-dashboard-widgets.ts` puts shared widgets in the organization default and personal widgets in that person's layout. It skips any layout that already exists.

## Changed files

| Area | Files |
| --- | --- |
| SDK | `sdk/src/dashboard-layouts.ts`, `resources/dashboard-layouts.ts`, `client.ts`, `contracts.ts`, `index.ts` |
| API | `modules/dashboard-layouts/*`, `modules/preferences/{index,preferences.service}.ts`, `modules/custom-modules/custom-modules.service.ts`, `http/routes.ts`, `scripts/copy-dashboard-widgets.ts` |
| Web, layouts | `src/features/layouts/*`, `src/features/home/*`, `src/features/insights/{catalog-sheet,dashboard-view,edit,tile-menu}.ts*`, `src/features/projects/overview/project-overview.tsx` |
| Web, pages | `src/app/(app)/page.tsx`, `_components/home-data.tsx`, `projects/[projectId]/*`, `src/app/api/dashboard-layouts/[surface]/route.ts` |

## Verification

| Check | Result |
| --- | --- |
| Tile refused by the API (`dashboard-layouts.routes.test.ts`, over HTTP with preference and module stores mocked) | Pass |
| A failed tile leaves the others (`project-overview.test.tsx`) | Pass |
| Default Home reads (`home-data.test.tsx`) | Pass: dashboard, sessions and My Work once each, two metric reads |
| SDK suite | Pass: 250 files, 2,038 tests |
| API suite | Pass: 669 files, 6,874 tests. 73 files, 703 tests skipped, including the route access matrix |
| Web suite | 905 of 906 files. Two tests in `app/dev/adaptive/_sections/table-demo.test.tsx` timed out at 5 s under load and pass alone |
| Web typecheck, final code | Pass |
| Web tests beside the changes, final code (`features/{home,insights,projects/overview}`, `app/(app)`, `design-system/adaptive/shell`, `lib`) | Pass: 148 files, 654 tests. The full web suite above ran before the last small edits |
| ESLint on changed files | No errors. Two warnings, both carried over from before |
| Prettier | Changed files pass except 8 that were already unformatted before this phase |
| API and SDK typecheck | Pass |
| Keyboard-only editing in Chromium (fixture page) | Pass: move, resize, remove, add, cancel; focus stayed on the handle and the new position was announced |
| Drag by the handle with a mouse (fixture page) | Pass |
| Screenshots, 1440×900 and 390×844, light and dark | `15-screens/`: Home, editing, catalog, project overview, project editing |
| `docs.check` | Not run: refused, the session is not authorized for the project |
| Widget script against a database | Not run |

Fewer requests for the default Home, counted from the code: 7 reads against 9 before. The layout read is new. The two widget reads and one unused "failed today" metric read are gone.

The screenshots and browser checks used a temporary page that mounted the real tile components and project overview with fixture data, without the app shell. It was removed afterwards. One screenshot run logged `Invalid or unexpected token` once; it did not recur in 24 further page loads.

## Deviations

- PROJ-1196 (independent Home sections) is not on `main`. This phase gives each section its own boundary instead of waiting. Expect conflicts in `home-data.tsx` and `home-dashboard.tsx` if the loading plan changes them.
- The Brief lists the default order as active work, recently completed, projects, agents, widgets. Home actually showed headline numbers, agents, My work, projects, recently completed, widgets. The default keeps what Home showed.
- A tile a person may not have is left out. Before, Home showed "Agent activity is not available" or "Issues are turned off" in its place. The agents message still shows when only the feature flag is off.
- Saved dashboards under `/dashboards` keep their own checks. The new per-tile refusal covers Home and project overviews.
- A widget whose read fails now says so instead of showing 0.
- "Save as organization default" also removes the saver's personal layout, so they follow what they set.

## Known limitations

- Signed-in pages were not opened, so the page menu (desktop and phone top bar), saving against the real API and live updates were not observed in a browser.
- A newly added Home tile shows "Shows after you save." until saved.
- On a project, one layout serves every project. Side panels no longer form their own column: a row is as tall as its taller tile.
- Anyone with a personal widget gets a personal layout from the script, so later changes to the default do not reach them.
- Widgets created through the service API or SDK after the script runs do not appear on Home.

## Follow-up actions

- Before deploying the web app, deploy the API and run `copy-dashboard-widgets.ts` as a dry run, then with `--apply`. Until the API is deployed, Home shows the built-in layout with a notice.
- Check Console's hosted Projects pages against the changed SDK.
- Decide whether to remove the `/dashboard-widgets` service API and SDK resource.
- Check Home and a project overview signed in, on desktop and a phone.
