# View heading, saved views and filter panel

Issue: PROJ-861 · Plan: Console interface standard in Projects, Phase 4 · Report: `reports/04-view-heading-and-filters.md`

## Objective

Projects gets Console's view heading, view editor, filter panel, summary line and manage-views page, connected to the API from Phase 3. The gallery shows them. Follow D02, D03, D05 and D08.

## Check first

- Phases 2 and 3 are on your branch. `@876/projects/views` and `@876/projects/list-views` resolve.
- `src/design-system/data/view-heading.tsx` (402 lines) shows the pin icon for "Make default" and has a separate "Pin this view" row. The new heading replaces both.

## Scope

New: `src/components/ui/views/`, `src/design-system/views/`, `src/lib/views/`, `src/app/api/list-views/`. Do not touch `data-table*.tsx`; Phase 5 works there at the same time.

## Requirements

### 1. Shared parts

Copy Shared UI `views/` to `src/components/ui/views/`, without tests for markup and without `view-sharing-picker`'s role option. Copy `components/use-view-heading.ts`, `lib/view-menu.ts` and `lib/collection-state.ts` changes that they import. Keep Projects' `record-collection-navigation.tsx` if it is the same; otherwise take Console's.

Copy Console `design-system/views/` to `src/design-system/views/`, and Console `design-system/data/view-heading.tsx` to `src/design-system/data/view-heading.next.tsx`. The old heading stays until its last caller moves (Phase 10), which renames the file. This is the one allowed overlap; add nothing that converts between the two.

### 2. Data hooks

| File | From |
| --- | --- |
| `src/lib/views/saved-view-hooks.ts` | `useSavedViews` and `useViewPreferences` in 876 `packages/personalization/src/react.ts` |
| `src/lib/views/use-projects-resource-view.ts` | Console `lib/views/use-console-resource-view.ts` with `use-console-table-display.ts` merged in |
| `src/lib/views/use-projects-view-list.ts` | Console `lib/views/use-console-view-list.ts` |
| `src/lib/views/use-view-phone-loader.ts` | Console file of the same name |
| `src/lib/views/load-resource-views.ts` | Console file of the same name, reading `projects.listViews` and `readPersonalViews` in parallel |
| `src/lib/views/view-api.ts` | Console file of the same name |

`loadResourceViews` returns `{ available: false }` when either read fails. The list then works on its standard views, and the menu says "Saved views are unavailable right now".

### 3. Web routes

`src/app/api/list-views/route.ts`, `[id]/route.ts` and `[id]/duplicate/route.ts`, following Console `app/api/views/`. Get the caller from `getProjectsApiContext()` and pass `actorUserId` and permissions. Never take an organization or user ID from the request. `src/app/api/view-preferences/[resource]/route.ts` stays; add `reorder-pins` if the pinned tabs call it.

### 4. Behaviour

| State | Heading | Actions beside it |
| --- | --- | --- |
| Standard view | "Active issues" | None |
| Standard view with conditions | Same, with the summary line | Save as view, Clear |
| Saved view | Its name | None |
| Saved view, changed | Its name | Save, Discard |
| Saved view of another person, changed | Its name | Save as new, Discard |
| Someone else saved first | Its name | Reload latest, Save as new |
| Creating or editing | Name field and sharing in the header | Save, Cancel |

- The title is the only view control. Its chevron appears on hover, on focus, and always on touch.
- The menu has search, Favourites, Standard views, My views, Shared with me, then New view, Edit filters, Manage views, Make default.
- Pinned views show as tabs under the heading (`pinned-view-tabs.tsx`), ten at most.
- On a phone the menu is a bottom sheet.
- The filter panel is adaptive: docked at the side on wide screens, a sheet on phones.
- Relation fields search the server one page at a time.

### 5. Gallery

Add a "Views" section to `/dev/adaptive` with fixture data: every state in the table above, the filter panel with each field type, and Manage views.

## Out of scope

Moving real pages, table settings.

## Verification

- Copy the behaviour tests: `view-heading-state.test.ts`, `use-resource-view.test.tsx`, the filter model tests
- New tests: a shared view cannot be edited without the right; the 409 path keeps the unsaved changes; a failed preferences read still shows standard views
- A browser spec for the gallery section: create, edit, discard, keyboard only
- Screenshots of each heading state and the filter panel
