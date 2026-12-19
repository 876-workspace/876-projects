# Resource lists and work lists report (interrupted)

Issue: PROJ-981 · Plan: Adaptive layer in 876 Projects, Phase 4 · Worker: Duet

## Summary of what finished

Console's `ResourceList` is in Projects, and every route in this phase now has an adaptive `PageHeader` whose actions are descriptors, so on phones they appear in the top bar's actions capsule. Cycles and Labels are fully on `ResourceList`, with phone row definitions. The other routes still render their existing list bodies (Projects' `DataTable`, which already draws phone rows from column metadata) inside the new header; moving those bodies onto `ResourceList` is what remains, listed below by route.

## What finished, by route

| Route | Header (`ResourceToolbar` → `PageHeader`, `PageAction[]`) | Body on `ResourceList` with a phone row |
| --- | --- | --- |
| `/issues` | Done (`issue-filter-bar.tsx`) | Remains |
| `/projects` | Done (`projects/(list)/page.tsx`, `projects-portfolio-view.tsx`; saved-view actions are commands) | Remains |
| `/goals` | Done (`goals/page.tsx`, `goal-filter-bar.tsx`) | Remains |
| `/initiatives` | Done (`initiatives/page.tsx`, `initiative-filter-bar.tsx`; Save view is a command) | Remains |
| `/cycles` | Done | Done: `cycle-list.tsx`, `CYCLE_PHONE_ROW` |
| `/triage` | Done (both headers) | Remains |
| `/my-work` | Done | Remains |
| `/inbox` | Done | Remains |
| `/notifications` | Done | Remains |
| `/labels` | Done (Add group is a secondary action) | Done: `LABEL_PHONE_ROW` in `labels-table.tsx`, also used by Settings > Labels |
| `/teams/[teamId]/cycles` | Done | Remains |
| `/activity` | Done | Remains |
| `/calendar` | Done | Remains (a calendar, not a list: needs its own phone layout decision) |
| `/task-lists` | No list page exists under `(app)` (only `/task-lists/new` and `[taskListId]/edit`) | Not applicable |

## Changes

- **Resource list** (`adaptive/resource-list/`): copied with the D05 import rewrites. Projects' unused `design-system/data/use-phone-list-pages.ts` and its test are deleted; the vendored `components/ui/phone-list/use-phone-list-pages.ts` replaces it (D05).
- **`heldRows`** (`adaptive/resource-list/held-rows.ts`, Projects only): a loader for lists the server already loads in full, so they can use `ResourceList` without a paging API.
- **`newAction` and `reloadAction`** (`projects-common-actions.ts`): Console's `addAction` and `refreshAction` with icons created at module scope, so client components can build actions during render.
- **Headers**: the 14 `ResourceToolbar` call sites of these routes now render `PageHeader.Root`, `PageHeader.Title` (the existing `ViewHeading` or `PageTitle`, with the description kept for screen readers), `PageHeader.Actions` and `PageHeader.Controls` (search, filter menus and active chips). Primary create links are `newAction`; menu items are command actions with handlers in `useActionCommands`.
- **Gallery**: a Lists section with fixture cycles and labels on the real Projects list components, and an empty state. `tests/ui/projects/adaptive/lists.spec.ts` is a Projects spec, since Console's lists spec is built on Console's users, organizations and apps.

## Changed files so far

- New: `src/design-system/adaptive/resource-list/*` (17 files, including `held-rows.ts` and test), `src/features/projects/components/cycle-list.tsx`, `list-phone-rows.test.tsx`, `src/app/dev/adaptive/_sections/lists-section.tsx`, `tests/ui/projects/adaptive/lists.spec.ts`
- Changed: `src/app/(app)/{activity,calendar,cycles,goals,inbox,initiatives,labels,my-work,notifications,triage}/page.tsx`, `src/app/(app)/projects/(list)/page.tsx`, `src/app/(app)/teams/[teamId]/cycles/page.tsx`, `src/features/projects/components/{issue-filter-bar,goal-filter-bar,issues-grid-controls,cycle-list-data,labels-table}.tsx`, `src/features/initiatives/initiative-filter-bar.tsx`, `src/features/projects/portfolio/projects-portfolio-view.tsx`, `src/design-system/adaptive/actions/projects-common-actions.ts`, `src/design-system/adaptive/SOURCE.md`, `src/app/dev/adaptive/page.tsx`, `sections.ts`
- Deleted: `src/design-system/data/use-phone-list-pages.ts`, `use-phone-list-pages.test.tsx`

## Verification run

| Check | Result |
| --- | --- |
| `pnpm exec vitest run --config vitest.config.ts src/features/projects/components src/features/initiatives src/features/projects/portfolio "src/app/(app)" src/design-system` | 249 of 261 files pass; 1,545 of 1,562 tests pass. All 17 failures also fail at the plan's base commit `085822b1` (run in a separate worktree): Board page (5), Docs hub (2), Shared rules, Time, Time approvals, settings navigation registry, project Gantt and Time tabs, Docs maintain, `data-table.test.tsx`, `list-view-switcher.test.tsx` and `issues-grid.test.tsx` |
| `src/design-system/adaptive/resource-list`, `list-phone-rows.test.tsx` | Passed |
| `NODE_OPTIONS=--max-old-space-size=4096 pnpm exec tsc --noEmit -p tsconfig.json` | 1 error, the same as on `main`: `cloudflare:workers` types |
| `pnpm exec eslint <changed files>` | Passed |
| Gallery browser spec (`lists.spec.ts`) | Not run: no browser in this session |
| Screenshots 390×844 and 1440×900, light and dark | Not taken: no browser in this session |

## Deviations

- `refresh` on `ResourceToolbar` also added disabled Import and Export placeholders to the menu. None of this phase's routes set it, but Phase 6 routes do; Console's `refreshAction` has no placeholders, so they will not carry over.
- Phone rows for Labels drop the inline group picker that the old phone table showed; the group is still changed from the label's page.
- Saved-view menu items on Projects and Initiatives now carry icons, because adaptive menus require one per row.

## What remains

1. Move the list bodies of `/issues`, `/projects`, `/goals`, `/initiatives`, `/triage`, `/my-work`, `/inbox`, `/notifications`, `/teams/[teamId]/cycles` and `/activity` onto `ResourceList.Body` with a phone row each. The paged ones (Issues, Projects, Goals) need a client loader over their existing `/api` routes for scroll loading (Console D12); the rest can use `heldRows`.
2. Decide the phone layout for `/calendar` (month and week grids), which is not a list.
3. Make each route's `loading.tsx` match the final geometry and use `adaptive/states` for empty, no-results, error and access (playbook steps 7).
4. Run `lists.spec.ts` and take the screenshots on a machine with browsers.

## Follow-up actions

- Resume from item 1 above in the next session on this branch, then rebase Phases 5 to 7 onto it.
