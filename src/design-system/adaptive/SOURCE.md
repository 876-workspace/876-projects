# Source of the adaptive layer

Projects keeps its own copy of Console's adaptive layer (plan `projects-adaptive-layer`, D01). This file records where the copy came from and every place it intentionally differs, so a later sync is a diff and not a rewrite (D03).

## Source

| Field | Value |
| --- | --- |
| Repository | 876-workspace/876 |
| Commit | `e846551a309dd8c0add010d48255afe881c76a9b` (`e846551a3`) |
| Layer | `apps/console/src/design-system/adaptive/` |
| Styles | `apps/console/src/design-system/theme/adaptive.css`, `phone-screens.css` |
| Gallery | `apps/console/src/app/dev/adaptive/` |
| Browser specs | `tests/ui/console/adaptive/` |
| Shared modules | `packages/ui/src/` (`@876/ui`), `packages/core/src/utils` (`@876/core/utils`) |

## How to sync

1. In 876-workspace/876, diff `apps/console/src/design-system/adaptive/`, `theme/adaptive.css` and `theme/phone-screens.css` between the commit above and the new one.
2. Apply that diff here. Keep the import rewrites listed below.
3. Add any new tokens the styles read to `theme/tokens.css` with Projects values (D04).
4. Update the commit above and the tables below. Each sync is its own Issue.

## Copied modules

| Projects path | Console path | Since |
| --- | --- | --- |
| `adaptive/environment/` | `adaptive/environment/` | Phase 1 |
| `adaptive/states/` | `adaptive/states/` | Phase 1 |
| `theme/adaptive.css` | `theme/adaptive.css` | Phase 1 |
| `theme/phone-screens.css` | `theme/phone-screens.css` | Phase 1 |
| `adaptive/overlay/` (with `presentations/`) | `adaptive/overlay/` | Phase 2 |
| `adaptive/actions/` | `adaptive/actions/` | Phase 2 |
| `adaptive/page-header/` | `adaptive/page-header/` | Phase 2 |
| `adaptive/form/` | `adaptive/form/` | Phase 2 |
| `adaptive/shell/` | `adaptive/shell/` | Phase 2 (copied with the overlays and actions it is entangled with; wired into the Projects shell in Phase 3) |
| `adaptive/no-arbitrary-values.test.ts` | `adaptive/no-arbitrary-values.test.ts` | Phase 2 |
| `src/test/phone-shell-harness.tsx` | `apps/console/src/test/phone-shell-harness.tsx` | Phase 2 |
| `adaptive/resource-list/` | `adaptive/resource-list/` | Phase 4 |
| `adaptive/record-detail/` | `adaptive/record-detail/` | Phase 5 |
| `adaptive/pwa/` | `adaptive/pwa/` | Phase 7 |
| `app/api/vitals/route.ts` (and its test) | `app/api/vitals/route.ts` | Phase 7 |
| `components/ui/components/service-worker-registration.tsx` (and its test) | `packages/ui/src/components/service-worker-registration.tsx` | Phase 7 (adds `updateMode` and `onlineMode`; same `/sw.js` registration and development cleanup as before) |
| `design-system/layout/app-shell.tsx` | `design-system/layout/app-shell.tsx` | Phase 3 (document scroll on compact, Console D07) |
| `design-system/layout/page.tsx` | `design-system/layout/page.tsx` | Phase 3 (`PageBack` declares the top bar's back target; no fixed back button) |

## Vendored shared modules (D05)

Copied unchanged from `packages/ui/src/` into `src/components/ui/`. They keep their relative imports, which resolve to Projects' existing copies of `components/`, `hooks/`, `lib/` and `icons.ts`.

| Projects path | Source | Since |
| --- | --- | --- |
| `components/ui/phone-list/` | `@876/ui/phone-list`, without `phone-list-switch.tsx` (deleted in Phase 6 with `useIsMobile`; nothing used it) | Phase 1 |
| `components/ui/tab-bar/` | `@876/ui/tab-bar` | Phase 1 |
| `components/ui/views/record-collection-navigation.tsx` | `@876/ui/views/record-collection-navigation` | Phase 1 |
| `components/ui/components/use-long-press.ts` | imported by `phone-list/swipe-row.tsx` | Phase 1 |
| `components/ui/lib/collection-state.ts`, `collection-params.ts` | imported by `record-collection-navigation.tsx` | Phase 1 |

Kept as Projects' own version instead of the Console copy:

| Projects path | Why |
| --- | --- |
| `components/ui/lib/list-view.ts` | Projects' version is a superset: it adds the `grid` view and defaults to the first allowed option. Console's callers only use `table`, `list` and `cards`, so they work with it unchanged. |
| `components/ui/icons.ts` | Projects keeps its own icon list. Icons the layer uses are added to it, with Console's alias, as each phase needs them. Added so far: `Funnel` (Phase 2). |

`components/ui/styles.css` imports `tab-bar/tab-bar.css`, as `@876/ui/styles.css` does.

## Import rewrites

These are the only edits allowed inside copied layer files (D05). Apply them after every sync.

| Console import | Projects import |
| --- | --- |
| `@876/core/utils` | `@/lib/utils` |
| `@876/ui/<path>` | `@/components/ui/<path>` |

Files rewritten so far: `resource-list/*`, `layout/app-shell.tsx` (also `@876/ui/sidebar` → `@/components/ui/components/sidebar`), `app/dev/adaptive/_sections/shell-section.tsx`, `actions/action-commands.test.tsx`, `actions/common-actions.test.ts`, `actions/common-actions.ts`, `form/form-actions.tsx`, `overlay/overlay-parts.tsx`, `overlay/overlay.test.tsx`, `overlay/presentations/docked-presentation.tsx`, `page-header/page-header-actions.tsx`, `page-header/page-header.tsx`, `shell/more-navigation.tsx`, `shell/phone-dock.tsx`, `shell/phone-top-bar.test.tsx`, `shell/phone-top-bar.tsx`, `shell/status-ring.tsx`, `states/empty.tsx`, `states/list-states.tsx`, `record-detail/*`, `app/dev/adaptive/_sections/records-section.tsx`, `pwa/*` (also `@876/ui/service-worker-registration` → `@/components/ui/components/service-worker-registration`, where Projects keeps that file).

## Intentional differences

| File | Difference | Why |
| --- | --- | --- |
| `app/dev/adaptive/page.tsx`, `sections.ts` | Lists only the sections that exist in Projects so far; adds a `states` section. | Later phases add overlays, actions, shell, lists, records and PWA. Console shows list states inside its lists section; Projects shows them on their own until Phase 4 brings the lists section. |
| `app/dev/adaptive/_sections/states-section.tsx` | Projects only. | As above. |
| `tests/ui/projects/adaptive/*.spec.ts` | Project names `projects-phone-*` instead of `console-phone-*`. | Projects' Playwright projects (`playwright.config.ts`). |
| `adaptive/actions/projects-common-actions.ts` (and its test) | Projects only: `createIssueAction`, `createGoalAction`, `openSearchAction` and `OPEN_SEARCH_COMMAND`. | Console's tests and gallery use its Users, Organizations and Apps header actions from `app/(app)/{users,orgs,apps}/_lib/`. Projects has no such pages; these are its equivalents. |
| `adaptive/actions/place-actions.test.ts`, `adaptive/page-header/page-header.test.tsx` | The Console header cases (Users, Organizations, Apps) are replaced by Issues and Goals headers built from `projects-common-actions.ts`. | As above. The rest of each test is unchanged. |
| `app/dev/adaptive/_sections/actions-section.tsx`, `tests/ui/projects/adaptive/actions.spec.ts` | Header switcher offers Fixtures, Issues and Goals instead of Fixtures, Users, Organizations and Apps; the Search command replaces Sync from code. | As above. |
| `tests/ui/projects/adaptive/*.spec.ts` | Screenshot projects are `projects-phone-ios` and `projects-desktop-chromium`. | Projects' Playwright project names. |
| `adaptive/resource-list/held-rows.ts` (and its test) | Projects only: `heldRows(rows)`, a `ResourceList` loader that returns rows the server already loaded in full as one page. | Several Projects lists (cycles, labels) load every row on the server and have no paging API. |
| `adaptive/actions/projects-common-actions.ts`: `newAction`, `reloadAction` | Projects only: Console's `addAction` and `refreshAction` with icons created once at module scope. | Client components build header actions during render; an icon element created there carries its owner, and the phone actions registry compares descriptors as JSON, which fails on that in development. Console builds most of its actions on the server. |
| `app/dev/adaptive/_sections/lists-section.tsx`, `tests/ui/projects/adaptive/lists.spec.ts` | Projects-only fixtures (cycles and labels on the real Projects list components) instead of Console's users, organizations and apps lists. | Console's lists section is built on Console resources. |
| `adaptive/shell/projects-top-bars.ts` (and its test) | Projects only: `resolveProjectsTopBar` and `projectsParentRoute`, with Projects' route tables. | Console's `resolve-top-bar.ts` holds Console's routes and stays a clean copy; the Projects shell passes `resolveProjectsTopBar(pathname)` to `PhoneTopBar` as `defaults`. Its matching rules are the same as Console's. Source of the tables: `plans/projects-adaptive-layer/research/phone-top-bar-survey.md`. |
| `adaptive/shell/phone-dock.tsx`, `adaptive/shell/more-navigation.tsx`, `adaptive/states/list-states.tsx` | Product name strings read "Projects" instead of "Console": the dock's "Projects navigation" label, More's "Every other place in Projects", and the access state's default contact "a Projects administrator". | User-visible copy. Re-apply after each sync, or make the name a prop in Console. |
| `app/dev/adaptive/_sections/shell-section.tsx`, `tests/ui/projects/adaptive/shell.spec.ts` | Fixture titles, dock tabs and More groups are Projects destinations (Issues, Home, Webhook endpoints, an issue record and form). | Console's fixtures name Console pages. |
| `app/dev/adaptive/_sections/records-section.tsx`, `tests/ui/projects/adaptive/records.spec.ts` | Issue and project fixtures (Edit, Archive and Delete; Comment and Assign as quick actions) instead of users and organizations (Ban, Purge, Sessions); icons are created once at module scope; the signed-in block of the spec is left out. | Console's fixtures are Console records. Projects has no signed-in Playwright helper yet. |
| `components/ui/components/sidebar.tsx` (Projects' own copy of `@876/ui/sidebar`) | Reads `useIsCompact()` instead of `useIsMobile()`. | Phase 6 deletes `useIsMobile` (plan scope item 2). |
| `theme/phone.css` | Projects' file keeps its phone list row (`.ds-mrow`) and page-title button rules; the old tab bar, title bar, capsule and page-column rules are gone, as in Console. | Projects' `DataTable` still draws phone rows from those rules. |
| `adaptive/pwa/install-hint.tsx` (and its test) | The card reads "Add Projects to your Home Screen" and "Open Projects from your Home Screen". | User-visible copy; re-apply after each sync. |
| `app/api/vitals/route.ts` | Imports `apiError` and `apiSuccess` from `@876/projects/shared/core/api` instead of `@876/core/api`; the test's sample route is an issue page. | Projects' API helpers live there. |
| `app/dev/adaptive/_sections/pwa-section.tsx`, `tests/ui/projects/adaptive/pwa.spec.ts` | No Reduce visual effects toggle; no manifest test; the theme-colour and worker tests open `/login`, the offline test `/issues`, and the dark theme colour is Projects' `#111214`. | Projects has no such toggle, and its manifest is out of this plan's scope. |
| `components/shell/workspace-announcement-region.tsx` | Passes `watchUpdates={false}` and `watchConnectivity={false}` to `AnnouncementRegion`. | `UpdatePrompt` and `OfflineBanner` replace the region's update and offline bars (Brief 07). |
| `app/layout.tsx`, `app/(app)/layout.tsx` | `EnvironmentScript` in the root `<head>`; `EnvironmentProvider` around the signed-in `Shell`, seeded by `resolveInitialEnvironment()`. | Same placement as Console's root and `(app)` layouts (Console D03). |

## Tokens added to `theme/tokens.css` (D04)

`adaptive.css` and `phone-screens.css` read 70 `--console-*` tokens that Projects did not define. They were added to the `:root` block of `tokens.css`, under the comment "Adaptive layer", with these rules:

- Colours point at existing Projects tokens, so the Projects look is kept: `--console-chrome-surface`, `--console-chrome-surface-lite`, `--console-overlay-surface` and `--console-overlay-surface-translucent` are built from `--console-raised`; `--console-overlay-radius` is `--console-radius-modal`.
- Where Projects already has the same measure under another name, the new token points at it: `--console-topbar-h` is `--console-phone-bar-height`, `--console-topbar-title-gap` is `--console-phone-title-gap`.
- Every other new token is a size, timing or easing with no Projects equivalent and takes Console's value.
- The desktop block (`min-width: 48rem`) adds Console's desktop values for `--console-overlay-menu-radius`, `--console-overlay-menu-row-h` and `--console-header-controls-gap`.
- No existing Projects token value changed.

Variables the styles read that are not tokens, set at run time by the browser, Base UI, Tailwind or the overlay code: `--available-height`, `--drawer-snap-point-offset`, `--drawer-swipe-movement-x`, `--drawer-swipe-movement-y`, `--ds-overlay-sheet-max`, `--spacing`, `--transform-origin`.

`theme/tokens.json` records the text tokens with Projects' font-size scale (`calc(… * var(--projects-font-scale, 1))`), as `tokens.css` already defines them; `theme-tokens.test.ts` failed on `main` without this.
