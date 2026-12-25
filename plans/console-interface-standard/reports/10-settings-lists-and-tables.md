# Report: Settings lists, hand-built tables and removal of old list code

Phase 10. Brief: `briefs/10-settings-lists-and-tables.md`.

## Summary

The settings lists run on the shared list, table and phone rows. Users, webhook deliveries and automation runs have views, and their filters, search, sort and paging run in the API. The hand-built record tables use the shared table, and the old list code is deleted. Nothing is committed.

The first attempt ended without a report and left most of the work uncommitted. The second attempt checked it, finished it and ran the checks.

## Changes

- **Users** open on Active, with Invited, Deactivated and All. The API reads members and invitations from Core as the signed-in person and runs the view over them.
- **Webhook deliveries** and **automation runs** have All and Failed views.
- **Other settings lists** (templates, layouts, custom modules, work item types, workflows, custom fields, integrations, imports, webhook endpoints, automation rules, shared rules, project rules, capacity, budgets) search and sort in the browser.
- **Hand-built tables** use `DataTable` or `Table`.
- **Old standard** deleted: the old view heading, `use-view-preference`, `list-filter-menu`, `filter-chips`, `filter-href`, `density-control`, `lib/personalization/list-view`, the saved-view filter schemas of projects, initiatives and plans, their subject types, and the grid variant.
- **Saved views** (`savedViews`) now hold only reports and dashboards. Older rows of lists stay in the database and are not served.

## Changed files

| Area    | Files                                                                                                                                                                               |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lists   | `src/features/lists/{complete-list,webhook-deliveries-list,automation-runs-list}.tsx`, `src/app/(app)/settings/**`, `src/features/{finance,guidance,projects,reports,templates}/**` |
| Tables  | `src/features/{reviews,delivery-library,fleet,customers}/**`, `docs/maintain/_components/entity-coverage.tsx`, `runs/ai-catalog/{models,harnesses,providers}/[key]`                 |
| Filters | `src/design-system/overlays/filter-menu.tsx`, `src/components/patterns/url-select-filter.tsx`, `src/lib/search-params.ts`, calendar, docs maintenance, Agents and report pages      |
| API     | `modules/teams/user-list.ts`, `webhooks/delivery-list.ts`, `automation/{run-list,rule-access}.ts`, `coordination/**`, `list-views/stored-list-filters.ts`                           |
| SDK     | `views/resources/settings.ts`, `coordination.ts`, `list-rows.ts`, `list-views.ts`                                                                                                   |
| Tests   | New users list test, invite actions test and automation runs permission test; tests updated for the new lists and subject types; tests of deleted code removed                      |

## Verification

| Check                                             | Command                                                                                                   | Result                                                                                                                    |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Old code greps                                    | `git grep -lE "data/view-heading.next\|list-filter-menu\|status-filter-heading\|variant=\"grid\"" -- src` | Pass: no matches                                                                                                          |
| Typecheck: web, API, SDK, MCP, CLI                | `npx tsc --noEmit` in each (API needs 12 GB of heap)                                                      | Pass                                                                                                                      |
| ESLint on changed files                           | `npx eslint`                                                                                              | Pass: no errors, 4 unused-variable warnings                                                                               |
| Web test suite                                    | `npx vitest run`                                                                                          | 4615 pass, 1 timed out (`docs-bulk-actions.test.tsx`, untouched; 11 of 11 pass when run alone)                            |
| API unit suite                                    | `cd apps/api && npx vitest run`                                                                           | Pass: 6873, 728 skipped                                                                                                   |
| SDK tests                                         | `cd sdk && npx vitest run`                                                                                | Pass: 2037                                                                                                                |
| Lists, coordination and saved views on PostgreSQL | list view, coordination persistence and `project-p4-fixes` integration tests, on a temporary cluster      | Pass: 100                                                                                                                 |
| Project access matrix                             | `vitest.knowledge-db.config.ts`, matrix file only                                                         | 4 pass; 2 fail: 65 unlisted GET routes and `milestone-promotions/origin`, the count and route Phase 9 reports on the base |
| Documentation check                               | `eight76 docs check --changed --base HEAD`                                                                | No documentation changes required                                                                                         |
| Production build                                  | `pnpm build:next`                                                                                         | Pass                                                                                                                      |
| Screenshots                                       |                                                                                                           | Not run: the users, webhooks, templates and customer pages need a signed-in workspace                                     |

## Deviations

- **Three AI catalogue record pages** (model, harness and provider) were not named in the Brief. They built raw tables, so they use `Table` now.
- **Pages that are not record lists** (calendar, docs maintenance, Agents, reports) still used the files the Brief deletes. They have no views, so they got a small `MenuButton`, `FilterMenu` and `AppliedFilters` in the design system. Their Filter and Display buttons now look like the outline button on list pages, without the icon. Docs maintenance searches with `QuerySearchBar`.
- **Rates** have no list page, only forms to add and edit one. The unused rate list was deleted.
- **Data exports** is a settings form with no list, so it did not change.
- **The custom module month calendar** keeps its own grid markup, as the weekly time grid does.

## Known limitations

- A list without views searches and sorts what one request returns. Import jobs return 25 by default, as before, so older jobs are not listed.

## Follow-up actions

- Take the screenshots on a signed-in preview.
- Add the 65 unlisted routes to the project access matrix and fix `milestone-promotions/origin`.
