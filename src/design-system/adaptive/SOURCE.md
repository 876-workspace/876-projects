# Source of the adaptive layer

Projects keeps its own copy of Console's adaptive layer (plan `projects-adaptive-layer`, D01). This file records where the copy came from and every place it intentionally differs, so a later sync is a diff and not a rewrite (D03).

## Source

| Field          | Value                                                                         |
| -------------- | ----------------------------------------------------------------------------- |
| Repository     | 876-workspace/876                                                             |
| Commit         | `d270cc5ed4d30469d9dea78b48726002ac75127b` (`d270cc5ed`)                      |
| Layer          | `apps/console/src/design-system/adaptive/`                                    |
| Styles         | `apps/console/src/design-system/theme/adaptive.css`, `phone-screens.css`      |
| Gallery        | `apps/console/src/app/dev/adaptive/`                                          |
| Browser specs  | `tests/ui/console/adaptive/`                                                  |
| Shared modules | `packages/ui/src/` (`@876/ui`), `packages/core/src/utils` (`@876/core/utils`) |

## How to sync

1. In 876-workspace/876, diff `apps/console/src/design-system/adaptive/`, `theme/adaptive.css` and `theme/phone-screens.css` between the commit above and the new one.
2. Apply that diff here. Keep the import rewrites listed below.
3. Add any new tokens the styles read to `theme/tokens.css` with Projects values (D04).
4. Update the commit above and the tables below. Each sync is its own Issue.

## Copied modules

| Projects path                                                             | Console path                                                 | Since                                                                                                         |
| ------------------------------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| `adaptive/environment/`                                                   | `adaptive/environment/`                                      | Phase 1                                                                                                       |
| `adaptive/states/`                                                        | `adaptive/states/`                                           | Phase 1                                                                                                       |
| `theme/adaptive.css`                                                      | `theme/adaptive.css`                                         | Phase 1                                                                                                       |
| `theme/phone-screens.css`                                                 | `theme/phone-screens.css`                                    | Phase 1                                                                                                       |
| `adaptive/overlay/` (with `presentations/`)                               | `adaptive/overlay/`                                          | Phase 2                                                                                                       |
| `adaptive/actions/`                                                       | `adaptive/actions/`                                          | Phase 2                                                                                                       |
| `adaptive/page-header/`                                                   | `adaptive/page-header/`                                      | Phase 2                                                                                                       |
| `adaptive/form/`                                                          | `adaptive/form/`                                             | Phase 2                                                                                                       |
| `adaptive/shell/`                                                         | `adaptive/shell/`                                            | Phase 2 (copied with the overlays and actions it is entangled with; wired into the Projects shell in Phase 3) |
| `adaptive/no-arbitrary-values.test.ts`                                    | `adaptive/no-arbitrary-values.test.ts`                       | Phase 2                                                                                                       |
| `src/test/phone-shell-harness.tsx`                                        | `apps/console/src/test/phone-shell-harness.tsx`              | Phase 2                                                                                                       |
| `adaptive/resource-list/`                                                 | `adaptive/resource-list/`                                    | Phase 4                                                                                                       |
| `adaptive/record-detail/`                                                 | `adaptive/record-detail/`                                    | Phase 5                                                                                                       |
| `adaptive/pwa/`                                                           | `adaptive/pwa/`                                              | Phase 7                                                                                                       |
| `app/api/vitals/route.ts` (and its test)                                  | `app/api/vitals/route.ts`                                    | Phase 7                                                                                                       |
| `components/ui/components/service-worker-registration.tsx` (and its test) | `packages/ui/src/components/service-worker-registration.tsx` | Phase 7 (adds `updateMode` and `onlineMode`; same `/sw.js` registration and development cleanup as before)    |
| `design-system/layout/app-shell.tsx`                                      | `design-system/layout/app-shell.tsx`                         | Phase 3 (document scroll on compact, Console D07)                                                             |
| `design-system/layout/page.tsx`                                           | `design-system/layout/page.tsx`                              | Phase 3 (`PageBack` declares the top bar's back target; no fixed back button)                                 |
| `design-system/layout/list-footer.tsx`                                    | `design-system/layout/list-footer.tsx`                       | Interface standard Phase 2                                                                                    |
| `adaptive/page-header/section-row-slot.tsx`                               | `adaptive/page-header/section-row-slot.tsx`                  | Interface standard Phase 2                                                                                    |
| `components/patterns/query-search-bar.tsx`                                | `components/patterns/query-search-bar.tsx`                   | Interface standard Phase 2                                                                                    |
| `components/shell/sidebar-resize.tsx`                                     | `components/shell/sidebar-resize.tsx`                        | Interface standard Phase 2 (the storage key is `projects.sidebar.width`)                                      |

## Views

Copied in the interface standard plan's Phase 4, from the commit above.

| Projects path                                                       | Source                                                                   |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `components/ui/views/`                                              | `packages/ui/src/views/`                                                 |
| `components/ui/components/use-view-heading.ts`, `lib/view-menu.ts`  | the same paths in `packages/ui/src/`                                     |
| `design-system/views/`                                              | `design-system/views/`                                                   |
| `design-system/data/view-heading.tsx`                               | `design-system/data/view-heading.tsx`                                    |
| `lib/views/saved-view-hooks.ts`                                     | `packages/personalization/src/react.ts`                                  |
| `lib/views/use-projects-resource-view.ts`                           | `lib/views/use-console-resource-view.ts`, `use-console-table-display.ts` |
| `lib/views/use-projects-view-list.ts`                               | `lib/views/use-console-view-list.ts`                                     |
| `lib/views/{load-resource-views,view-api,use-view-phone-loader}.ts` | the same names in Console's `lib/views/`                                 |
| `app/api/list-views/`                                               | `app/api/views/`                                                         |

Differences:

- A view is private or shared with the organization. There is no role sharing, so the sharing picker has two options.
- A view may belong to one project (`projectId`).
- `layout` is a URL parameter and part of a view. Column widths and pins stay on the device; there is no `table` parameter.
- The menu holds New view, Edit filters, Manage views and Make default. Console's separate default menu is not copied.
- When someone else saved first, the editor closes and the heading offers Reload latest and Save as new.
- Relation fields load their names from `/api/list-views/options`, one page at a time.
- `view-heading.tsx` holds the preference host a menu outside a resource view uses.

## Table

From the interface standard plan's Phase 5. Projects has one record table (D07): Console's look with the controls of `@876/ui`'s `DataTable`, so these files are Projects' own and are not copied over by a sync.

| Projects path (`design-system/data/`)    | Read for                                                                                   |
| ---------------------------------------- | ------------------------------------------------------------------------------------------ |
| `data-table.tsx`, `data-table-widths.ts` | `design-system/data/data-table.tsx`, `packages/ui/src/components/data-table.tsx`           |
| `data-table-column-header.tsx`           | `design-system/data/data-table-column-header.tsx`                                          |
| `data-table-settings.tsx`                | `packages/ui/src/components/data-table-settings.tsx`                                       |
| `data-table-action-bar.tsx`              | `packages/ui/src/components/data-table-action-bar.tsx`                                     |
| `table-view.tsx`                         | `packages/ui/src/views/table-view.ts`, `packages/invoice/src/react/view-column-header.tsx` |

A table without a `phoneRow` scrolls sideways on a phone with its first column fixed.

## Activity timeline

From the interface standard plan's Phase 12. `components/ui/activity/` is copied from `packages/ui/src/activity/`, without its test. Keep these differences when syncing:

- Days and times use the viewer's locale and time zone, not the organization's regional settings.
- A change marked `long` says it changed and shows both values on request.
- `actorMark` is an agent's harness mark, drawn with Projects' `ActivityAgentMark`. Entries name no people, apps or organizations with marks, so `EntityLabel` is not copied.
- `ActivityFilters` (event type and date range) is left out. Projects filters by kind with `ActivityViewTabs` and by person with `ActorFilterSelect`.
- The spinner and error state use Projects' copies of those components.

`features/activity/` is Projects' own: the event kinds come from `@876/projects/activity-kinds`, and `to-activity-entry.ts` is the only place an event gets its sentence.

## Vendored shared modules (D05)

Copied unchanged from `packages/ui/src/` into `src/components/ui/`. They keep their relative imports, which resolve to Projects' existing copies of `components/`, `hooks/`, `lib/` and `icons.ts`.

| Projects path                                                   | Source                                                                                                         | Since   |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ------- |
| `components/ui/phone-list/`                                     | `@876/ui/phone-list`, without `phone-list-switch.tsx` (deleted in Phase 6 with `useIsMobile`; nothing used it) | Phase 1 |
| `components/ui/tab-bar/`                                        | `@876/ui/tab-bar`                                                                                              | Phase 1 |
| `components/ui/views/record-collection-navigation.tsx`          | `@876/ui/views/record-collection-navigation`                                                                   | Phase 1 |
| `components/ui/components/use-long-press.ts`                    | imported by `phone-list/swipe-row.tsx`                                                                         | Phase 1 |
| `components/ui/lib/collection-state.ts`, `collection-params.ts` | imported by `record-collection-navigation.tsx`                                                                 | Phase 1 |

Kept as Projects' own version instead of the Console copy:

| Projects path                    | Why                                                                                                                                                                                        |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `components/ui/lib/list-view.ts` | Projects' version is a superset: it adds the `grid` view and defaults to the first allowed option. Console's callers only use `table`, `list` and `cards`, so they work with it unchanged. |
| `components/ui/icons.ts`         | Projects keeps its own icon list. Icons the layer uses are added to it, with Console's alias, as each phase needs them. Added so far: `Funnel` (Phase 2).                                  |

`components/ui/styles.css` imports `tab-bar/tab-bar.css`, as `@876/ui/styles.css` does.

## Import rewrites

These are the only edits allowed inside copied layer files (D05). Apply them after every sync.

| Console import    | Projects import          |
| ----------------- | ------------------------ |
| `@876/core/utils` | `@/lib/utils`            |
| `@876/ui/<path>`  | `@/components/ui/<path>` |

Files rewritten so far: `resource-list/*`, `layout/app-shell.tsx` (also `@876/ui/sidebar` → `@/components/ui/components/sidebar`), `app/dev/adaptive/_sections/shell-section.tsx`, `actions/action-commands.test.tsx`, `actions/common-actions.test.ts`, `actions/common-actions.ts`, `form/form-actions.tsx`, `overlay/overlay-parts.tsx`, `overlay/overlay.test.tsx`, `overlay/presentations/docked-presentation.tsx`, `page-header/page-header-actions.tsx`, `page-header/page-header.tsx`, `shell/more-navigation.tsx`, `shell/phone-dock.tsx`, `shell/phone-top-bar.test.tsx`, `shell/phone-top-bar.tsx`, `shell/status-ring.tsx`, `states/empty.tsx`, `states/list-states.tsx`, `record-detail/*`, `app/dev/adaptive/_sections/records-section.tsx`, `pwa/*` (also `@876/ui/service-worker-registration` → `@/components/ui/components/service-worker-registration`, where Projects keeps that file).

## Intentional differences

| File                                                                                                     | Difference                                                                                                                                                                                                                                 | Why                                                                                                                                                                                                                                                                                                             |
| -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app/dev/adaptive/page.tsx`, `sections.ts`                                                               | Lists only the sections that exist in Projects so far; adds a `states` section.                                                                                                                                                            | Later phases add overlays, actions, shell, lists, records and PWA. Console shows list states inside its lists section; Projects shows them on their own until Phase 4 brings the lists section.                                                                                                                 |
| `app/dev/adaptive/_sections/states-section.tsx`                                                          | Projects only.                                                                                                                                                                                                                             | As above.                                                                                                                                                                                                                                                                                                       |
| `tests/ui/projects/adaptive/*.spec.ts`                                                                   | Project names `projects-phone-*` instead of `console-phone-*`.                                                                                                                                                                             | Projects' Playwright projects (`playwright.config.ts`).                                                                                                                                                                                                                                                         |
| `adaptive/actions/projects-common-actions.ts` (and its test)                                             | Projects only: `createIssueAction`, `createGoalAction`, `openSearchAction` and `OPEN_SEARCH_COMMAND`.                                                                                                                                      | Console's tests and gallery use its Users, Organizations and Apps header actions from `app/(app)/{users,orgs,apps}/_lib/`. Projects has no such pages; these are its equivalents.                                                                                                                               |
| `adaptive/actions/place-actions.test.ts`, `adaptive/page-header/page-header.test.tsx`                    | The Console header cases (Users, Organizations, Apps) are replaced by Issues and Goals headers built from `projects-common-actions.ts`.                                                                                                    | As above. The rest of each test is unchanged.                                                                                                                                                                                                                                                                   |
| `app/dev/adaptive/_sections/actions-section.tsx`, `tests/ui/projects/adaptive/actions.spec.ts`           | Header switcher offers Fixtures, Issues and Goals instead of Fixtures, Users, Organizations and Apps; the Search command replaces Sync from code.                                                                                          | As above.                                                                                                                                                                                                                                                                                                       |
| `tests/ui/projects/adaptive/*.spec.ts`                                                                   | Screenshot projects are `projects-phone-ios` and `projects-desktop-chromium`.                                                                                                                                                              | Projects' Playwright project names.                                                                                                                                                                                                                                                                             |
| `adaptive/resource-list/held-rows.ts` (and its test)                                                     | Projects only: `heldRows(rows)`, a `ResourceList` loader that returns rows the server already loaded in full as one page.                                                                                                                  | Several Projects lists (cycles, labels) load every row on the server and have no paging API.                                                                                                                                                                                                                    |
| `adaptive/actions/projects-common-actions.ts`: `newAction`, `reloadAction`                               | Projects only: Console's `addAction` and `refreshAction` with icons created once at module scope.                                                                                                                                          | Client components build header actions during render; an icon element created there carries its owner, and the phone actions registry compares descriptors as JSON, which fails on that in development. Console builds most of its actions on the server.                                                       |
| `app/dev/adaptive/_sections/lists-section.tsx`, `tests/ui/projects/adaptive/lists.spec.ts`               | Projects-only fixtures (cycles and labels on the real Projects list components) instead of Console's users, organizations and apps lists.                                                                                                  | Console's lists section is built on Console resources.                                                                                                                                                                                                                                                          |
| `adaptive/shell/projects-top-bars.ts` (and its test)                                                     | Projects only: `resolveProjectsTopBar` and `projectsParentRoute`, with Projects' route tables.                                                                                                                                             | Console's `resolve-top-bar.ts` holds Console's routes and stays a clean copy; the Projects shell passes `resolveProjectsTopBar(pathname)` to `PhoneTopBar` as `defaults`. Its matching rules are the same as Console's. Source of the tables: `plans/projects-adaptive-layer/research/phone-top-bar-survey.md`. |
| `adaptive/shell/phone-dock.tsx`, `adaptive/shell/more-navigation.tsx`, `adaptive/states/list-states.tsx` | Product name strings read "Projects" instead of "Console": the dock's "Projects navigation" label, More's "Every other place in Projects", and the access state's default contact "a Projects administrator".                              | User-visible copy. Re-apply after each sync, or make the name a prop in Console.                                                                                                                                                                                                                                |
| `app/dev/adaptive/_sections/shell-section.tsx`, `tests/ui/projects/adaptive/shell.spec.ts`               | Fixture titles, dock tabs and More groups are Projects destinations (Issues, Home, Webhook endpoints, an issue record and form).                                                                                                           | Console's fixtures name Console pages.                                                                                                                                                                                                                                                                          |
| `app/dev/adaptive/_sections/records-section.tsx`, `tests/ui/projects/adaptive/records.spec.ts`           | Issue and project fixtures (Edit, Archive and Delete; Comment and Assign as quick actions) instead of users and organizations (Ban, Purge, Sessions); icons are created once at module scope; the signed-in block of the spec is left out. | Console's fixtures are Console records. Projects has no signed-in Playwright helper yet.                                                                                                                                                                                                                        |
| `components/ui/components/sidebar.tsx` (Projects' own copy of `@876/ui/sidebar`)                         | Reads `useIsCompact()` instead of `useIsMobile()`.                                                                                                                                                                                         | Phase 6 deletes `useIsMobile` (plan scope item 2).                                                                                                                                                                                                                                                              |
| `theme/phone.css`                                                                                        | Projects' file keeps its phone list row (`.ds-mrow`), page-title button and account sheet header (`.ds-account-header`) rules; the old tab bar, title bar, capsule and page-column rules are gone, as in Console.                          | Projects' `DataTable` still draws phone rows from those rules.                                                                                                                                                                                                                                                  |
| `adaptive/pwa/install-hint.tsx` (and its test)                                                           | The card reads "Add Projects to your Home Screen" and "Open Projects from your Home Screen".                                                                                                                                               | User-visible copy; re-apply after each sync.                                                                                                                                                                                                                                                                    |
| `app/api/vitals/route.ts`                                                                                | Imports `apiError` and `apiSuccess` from `@876/projects/shared/core/api` instead of `@876/core/api`; the test's sample route is an issue page.                                                                                             | Projects' API helpers live there.                                                                                                                                                                                                                                                                               |
| `app/dev/adaptive/_sections/pwa-section.tsx`, `tests/ui/projects/adaptive/pwa.spec.ts`                   | No Reduce visual effects toggle; no manifest test; the theme-colour and worker tests open `/login`, the offline test `/issues`, and the dark theme colour is Projects' `#111214`.                                                          | Projects has no such toggle, and its manifest is out of this plan's scope.                                                                                                                                                                                                                                      |
| `components/shell/workspace-announcement-region.tsx`                                                     | Passes `watchUpdates={false}` and `watchConnectivity={false}` to `AnnouncementRegion`.                                                                                                                                                     | `UpdatePrompt` and `OfflineBanner` replace the region's update and offline bars (Brief 07).                                                                                                                                                                                                                     |
| `app/layout.tsx`, `app/(app)/layout.tsx`                                                                 | `EnvironmentScript` in the root `<head>`; `EnvironmentProvider` around the signed-in `Shell`, seeded by `resolveInitialEnvironment()`.                                                                                                     | Same placement as Console's root and `(app)` layouts (Console D03).                                                                                                                                                                                                                                             |
| `design-system/adaptive/shell/phone-dock.tsx`                                                            | Defines `KEYBOARD_THRESHOLD` itself instead of importing it from `@876/ui/phone-shell`.                                                                                                                                                    | Projects does not copy that module.                                                                                                                                                                                                                                                                             |
| `components/shell/account-sheet.tsx`, `phone-shell.tsx`                                                  | More shows Appearance, the workspace, Install app, other apps and Sign out as rows, from Projects' own account controls. The sheet stays for the Settings account card.                                                                    | Console's account rows are Console destinations.                                                                                                                                                                                                                                                                |
| `design-system/data/data-table-pagination.tsx`                                                           | Keeps the explicit `previousHref` / `nextHref` mode, inside Console's `ListFooter`.                                                                                                                                                        | Several Projects lists build their own cursor links.                                                                                                                                                                                                                                                            |
| `navigation/destinations.ts`, `destination-icon.tsx`                                                     | Projects' own versions.                                                                                                                                                                                                                    | Table controls arrived with their own phase; destinations are Projects'.                                                                                                                                                                                                                                        |

Left for later interface standard phases, although Console changed them between the two commits: the loading ring, the saving button and the error notice copy (Phase 14: `primitives/button.tsx`, `overlays/sonner.tsx`, `layout/app-error.tsx`, `overlay/overlay-parts.tsx`, `resource-list/list-state-view.tsx`, `resource-list/phone-list-body.tsx`, `adaptive/collection-section/`, `adaptive/pickers/`) and the entity marks in the top bar (Phase 11: `shell/page-chrome.tsx`, `shell/phone-top-bar.tsx`). `pwa/chunk-reload.ts` stays: Console moved it to its shared UI package without changing what it does. `primitives/org-avatar.tsx` stays for the design page.

## Phone shell

Added in the interface standard plan's Phase 13. The top bar's reserve is Console's again: a root list's title sits under the capsule, not beside it.

| File                                            | Difference from Console                                                                                                                                                                                                  |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `components/shell/shell.tsx`, `phone-shell.tsx` | The usage ring and the time tracker are items of the capsule's status slot. The ring follows the top bar's configuration; the timer is in every bar, and takes no room while no timer runs. More has a Time tracker row. |
| `theme/adaptive.css`                            | An empty status slot, and a capsule with nothing else, are hidden. The capsule's 40px buttons have a 44px tap area. A running timer is drawn in the accent colour.                                                       |
| `components/ui/phone-list/phone-record-row.tsx` | The title takes up to two lines over one muted line, with one trailing value. A row with an amount and a meta puts the meta at the end of the muted line. Console draws two one-line rows with a value on each.          |

## Tokens added to `theme/tokens.css` (D04)

`adaptive.css` and `phone-screens.css` read 70 `--console-*` tokens that Projects did not define. They were added to the `:root` block of `tokens.css`, under the comment "Adaptive layer", with these rules:

- Colours point at existing Projects tokens, so the Projects look is kept: `--console-chrome-surface`, `--console-chrome-surface-lite`, `--console-overlay-surface` and `--console-overlay-surface-translucent` are built from `--console-raised`; `--console-overlay-radius` is `--console-radius-modal`.
- Where Projects already has the same measure under another name, the new token points at it: `--console-topbar-h` is `--console-phone-bar-height`, `--console-topbar-title-gap` is `--console-phone-title-gap`.
- Every other new token is a size, timing or easing with no Projects equivalent and takes Console's value.
- The desktop block (`min-width: 48rem`) adds Console's desktop values for `--console-overlay-menu-radius`, `--console-overlay-menu-row-h` and `--console-header-controls-gap`.
- No existing Projects token value changed.

Variables the styles read that are not tokens, set at run time by the browser, Base UI, Tailwind or the overlay code: `--available-height`, `--drawer-snap-point-offset`, `--drawer-swipe-movement-x`, `--drawer-swipe-movement-y`, `--ds-overlay-sheet-max`, `--spacing`, `--transform-origin`.

`theme/tokens.json` records the text tokens with Projects' font-size scale (`calc(… * var(--projects-font-scale, 1))`), as `tokens.css` already defines them; `theme-tokens.test.ts` failed on `main` without this.
