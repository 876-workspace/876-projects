# Report: View heading, saved views and filter panel

Phase 4. Brief: `briefs/04-view-heading-and-filters.md`.

## Summary

Projects has Console's view heading, view editor, filter panel, summary line, pinned tabs and Manage views page, connected to the list view API from Phase 3. The gallery at `/dev/adaptive?section=views` shows every state on fixture data. No page uses them yet.

## Changes

- The title is the view control. Its menu holds search, Favourites, Standard views, My views, Shared with me, New view, Edit filters, Manage views and Make default.
- New view and Edit filters turn the header into the editor: name, filters, display, sharing, Cancel, Save.
- When someone else saved first, the changes stay in the address and the heading offers Reload latest and Save as new.
- When saved views or preferences cannot be read, the list keeps its standard views and the menu says so.
- Relation filters search projects, goals, cycles and releases on the server, 50 names at a time, through a new API route `GET /list-views/options`. People come from the organization's members. Every kind is limited to what the caller may read.
- `reorder-pins` was added to the view preferences route, and `layout` to the view contract and its URL parameters.

## Changed files

| Area | Files |
| --- | --- |
| Shared parts | `src/components/ui/views/**`, `components/ui/components/use-view-heading.ts`, `components/ui/lib/view-menu.ts` |
| Interface | `src/design-system/views/**`, `src/design-system/data/view-heading.next.tsx` |
| Data hooks | `src/lib/views/**`, `src/lib/client/{list-views,view-preferences}.ts` |
| Web routes | `src/app/api/list-views/**`, `src/app/api/view-preferences/[resource]/route.ts` |
| API and SDK | `apps/api/src/modules/list-views/view-options.service.ts`, `sdk/src/list-views.ts`, `sdk/src/views/**` |
| Gallery | `src/app/dev/adaptive/_sections/views-section.tsx`, `tests/ui/projects/adaptive/views.spec.ts` |

## Verification

| Check | Result |
| --- | --- |
| `vitest run` on `components/ui/views`, `api/list-views`, `api/view-preferences`, `design-system`, `app/dev` | Pass: 61 files, 493 tests |
| `vitest run src/views src/list-views` in `sdk` | Pass: 15 tests |
| `vitest run` on `list-views`, `issues` and `work-structure` in `apps/api` | Pass: 699 tests; 39 skipped (they need a database) |
| `test:issues-db` on a local PostgreSQL 16 | Pass: 41 tests |
| `test:coordination-db` on a local PostgreSQL 16 | Pass: 13 tests |
| `tsc --noEmit` for the web app, API and MCP | Pass |
| ESLint on changed files | Pass |
| Browser spec `tests/ui/projects/adaptive/views.spec.ts` | Not run: no browser may be started here |
| Screenshots | Not run, for the same reason |

## Deviations

- Column widths and pins stay on the device. There is no `table` URL parameter, because D08 does not list one.
- Counts, fields and options are three routes under `/api/list-views`, shared by every list, instead of three per list.
- Edit filters on a saved view that the person may edit also opens its name and sharing.
- The sub-bar draws the pinned tabs, so each page places one part and not two.

## Known limitations

- The old `view-heading.tsx` stays until Phase 10.
- Issue lists have no filter for custom fields. The older filter had none either.

## Follow-up actions

- Phase 3's copy script test passed only once on the same database. It now cleans up its own rows.
- Run the browser spec and take the screenshots on a computer with a browser.
