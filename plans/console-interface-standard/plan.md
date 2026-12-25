# Console interface standard in Projects

Project: PROJ
Issue: PROJ-1294
Goal: Invoice and Console interface standard in Projects

## Summary

Projects copied Console's interface on 2026-12-15, with an instruction to copy structure and leave colours for later. Console then gained its colour look, table styling, pinned list footer, sidebar and phone changes. Projects also never took 876 Views, although two Issues for it are marked Done. This plan brings Projects to Console commit `d270cc5ed`, moves every list onto 876 Views run by the server, and deletes the older list code.

## Verified current state

Read on 2026-12-25 from 876-projects `0cefd9fd2` and 876 `d270cc5ed`. Code was read; the running apps were not compared in a browser. Phase 16 does that.

| Finding | Severity | Evidence |
| --- | --- | --- |
| Issues hides completed work without saying so. "My Issues", "Created by me" and "Workspace" also apply the default Active status | High | `src/app/(app)/issues/(list)/page.tsx`: `resolveListView(…, 'active')`, then `resolveIssueStatusIds(statusView.value, …)` for every view except saved ones |
| Initiatives filters after paging, so pages come up short | High | `src/features/initiatives/initiatives-data.tsx`: `loaded.filter(matchesFilters)` |
| Runs filters and sorts the loaded agent sessions in the browser | Medium | `src/features/delivery/components/runs-workspace.tsx` |
| The saved-view engine was never brought over. PROJ-855 and PROJ-856 are marked Done | High | No filter panel, summary line, pinned tabs or manage-views page exists on `main`. The only `ui/views` file is `record-collection-navigation.tsx` |
| The workspace Issues list can open saved views but not save one | High | No create call from the page; PROJ-753 and pull requests 311 and 483 are open |
| Headings read "Issues: Workspace"; the pin icon means "make default" while a separate row pins | Medium | `src/design-system/data/view-heading.tsx` |
| Console's colours are missing | High | `theme/tokens.css` has the earlier greys; Console renders Mist from `look-settings.ts` |
| Table headers, stripes, hover, footer and 12.5px text are the earlier design | High | `looks.css` and `list-footer.tsx` have no counterpart |
| Tables lack field settings, column menus, resize, pin, reorder and server sort | High | `data-table.tsx`, `data-table-column-header.tsx` |
| Two table designs on Issues and Runs | Medium | `variant="grid"` with a saved-views rail beside the normal table |
| 30 files use the plain table and 25 feature files build their own, not counting documentation content and exhibits; 11 old list files have no importer | Medium | `git grep` for `data/table'` and `<table` |
| Only 2 lists use the resource list component that PROJ-981 was to bring to the work lists | Medium | `cycle-list.tsx`, `labels-table.tsx` |
| No not-found page for 88 `notFound()` calls | Medium | No `not-found.tsx` under `src/app` |
| Missing: loading ring, saving buttons, record picker, collection sections, identity marks, sidebar resize | Medium | No matching file in Projects |
| Four designs for activity history | Medium | Phase 12 lists them |

Already right and kept: view preferences stored per person on the server, connection recovery, safe-area rules for the installed app, text scaling, personal themes, the dashboards editor and the usage ring.

## Decisions

- [Where the Console colour look lives in Projects](decisions/D01-colours-in-the-tokens.md)
- [Console source commit and copying rules](decisions/D02-console-source-and-copying.md)
- [List view contract and storage in Projects](decisions/D03-list-views-contract-and-storage.md)
- [One filter language for lists](decisions/D04-one-filter-language.md)
- [Standard views say what they run](decisions/D05-standard-views-say-what-they-run.md)
- [Lists run on the server](decisions/D06-lists-run-on-the-server.md)
- [One table component](decisions/D07-one-table-component.md)
- [URL parameters for lists](decisions/D08-url-parameters.md)
- [Order of work with the instant loading plan](decisions/D09-order-with-the-loading-plan.md)
- [Work left out of this plan](decisions/D10-left-out-of-this-plan.md)

## Phases

| Phase | Name | Issue | Starts after | Brief |
| --- | --- | --- | --- | --- |
| 1 | Console colours, sidebar and table look | PROJ-1295 | None | briefs/01-colour-look.md |
| 2 | Adaptive layer and base components at the current Console commit | PROJ-1296 | 1 | briefs/02-adaptive-layer-sync.md |
| 3 | List view contract, storage and API queries | PROJ-750 | None | briefs/03-list-views-contract-and-api.md |
| 4 | View heading, saved views and filter panel | PROJ-861 | 2, 3 | briefs/04-view-heading-and-filters.md |
| 5 | Data table settings and column controls | PROJ-1297 | 2, 3 | briefs/05-table-controls.md |
| 6 | Issue lists on 876 Views | PROJ-753 | 4, 5 | briefs/06-issue-lists.md |
| 7 | Project, goal, initiative and cycle lists | PROJ-1298 | 6 | briefs/07-planning-lists.md |
| 8 | Run, plan, report and decision lists | PROJ-1299 | 6 | briefs/08-delivery-lists.md |
| 9 | Customer, time, triage and custom module lists | PROJ-1300 | 6 | briefs/09-customer-time-and-intake-lists.md |
| 10 | Settings lists, hand-built tables and removal of old list code | PROJ-1301 | 7, 8, 9 | briefs/10-settings-lists-and-tables.md |
| 11 | Record headers, neighbours, identity marks and not-found pages | PROJ-865 | 6 | briefs/11-record-pages.md |
| 12 | One activity timeline for Projects records | PROJ-864 | 2 | briefs/12-activity-timeline.md |
| 13 | Phone shell, list rows and usage ring | PROJ-863 | 10 | briefs/13-phone-shell.md |
| 14 | Loading ring, saving buttons, pickers and form guards | PROJ-1302 | 2 | briefs/14-shared-controls.md |
| 15 | Personal Home layout and project overview tiles | PROJ-859 | 2 | briefs/15-home-layout.md |
| 16 | Side-by-side comparison with Console and list checks | PROJ-1303 | 1 to 15 | briefs/16-comparison-and-checks.md |
| 17 | Guides for lists, saved views and the interface standard | PROJ-1304 | 16 and the merge | briefs/17-documentation.md |

## Impact

| Area | Status | What |
| --- | --- | --- |
| Projects database | Affected | One new table; stored views copied by script (Phases 3, 15) |
| Projects API and SDK | Affected | List view routes, list queries, counts and fields (Phases 3, 7 to 9, 11, 12) |
| Permissions | Reuse | The checks each list has now; `projects.edit` for shared views |
| MCP and CLI | Reuse | Their query fields stay |
| Linear-compatible API | Affected | Filter translation (Phase 3) |
| Console's hosted Projects pages | Affected | They read Projects through the SDK. Check `packages/projects-provider-876` and `packages/projects-hosted` in 876 against the changed SDK before release |
| Customers from the 876 provider | Affected | Only conditions the provider can run (Phase 9) |
| Client portal | Affected | Look only |
| Billing, storage, email | Not affected | No records or files change |

## Risks

- **Stored views.** The copy script defaults to a dry run and keeps the old rows.
- **Wrong or widened results.** Scope sits outside the filter, unknown fields return 400, and each scoped list has a test.
- **Large history lists.** Phase 8 checks query plans before merge.
- **Overlap.** The loading plan (D09) and PROJ-1271 both touch nearby files.
- **Size.** Seventeen phases. The colours and tables (Phases 1 and 2) can be released first if the owner wants them early.

## Verification

Each phase runs the tests beside its changes, the typecheck of what it touched and ESLint. Full suites run in Phases 10 and 16. The owner sees screenshots after Phase 2 and Phase 6, before the pattern spreads to other lists.
