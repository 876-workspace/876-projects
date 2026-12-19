# Remaining pages and deletions report

Issue: PROJ-983 · Plan: Adaptive layer in 876 Projects, Phase 6 · Worker: Duet

## Summary

Every Projects page header is on the adaptive `PageHeader`, and every record header that used `DetailHero` is on `RecordDetail.Header`. `ResourceToolbar`, `FloatingActions`, `useIsMobile`, `DetailHero` and the leftover phone shell styles are deleted, and an ESLint rule keeps `src/design-system` from importing app code. The My Work plan's Briefs 01 and 04 to 09 and its D16 are updated in their own PR into `plan/my-work-and-inbox`.

## Changes

### Page headers, by group

48 `ResourceToolbar` call sites in 45 files became `PageHeader`, with primary and refresh actions as descriptors (`newAction`, `reloadAction`). 44 were converted by a mechanical rewrite of the toolbar's props; four needed hand work:

| Group | Files |
| --- | --- |
| Settings (16) | automation, capacity, custom modules, docs teamspaces, imports, integrations, labels, layouts, shared rules, teams, templates, users (`users-shell.tsx`), webhooks, work item types, workflow states, workflows |
| Reports and dashboards | `reports/page.tsx`, `reports/runs`, `reports/deployed` (2), `reports/ai-delivery` (2), `ai-delivery-filters.tsx` (2), `deployed-report-view.tsx`, `report-viewer.tsx`, `report-library-filters.tsx`, `dashboards/page.tsx`, `dashboards/[dashboardId]` |
| Customers | `customers-list-view.tsx`, `engagements-list-view.tsx` |
| Delivery and runs | `runs-workspace.tsx` (hand-converted: AI catalogue and Execution reports become overflow links), `project-runs-view.tsx`, `project-verification-view.tsx`, `projects/[projectId]/software` |
| Time | `time/page.tsx` (hand-converted: Add entry primary, Approvals secondary), `time/approvals` |
| Docs | `docs/page.tsx`, `projects/[projectId]/docs/maintain` |
| Custom modules | `m/[moduleKey]`, `m/[moduleKey]/reports`, `projects/[projectId]/m/[moduleKey]` |
| Decisions and plans | `decision-log.tsx`, `projects/[projectId]/decisions`, `plan-filter-bar.tsx` |
| Agents | `agents-page.tsx` |
| Project issues | `project-work-tabs.tsx` (hand-converted: New issue primary; the saved-view menu becomes overflow commands handled by `useActionCommands`, as on the portfolio in Phase 4) |
| Design | `design/_components/data-layout-specimens.tsx` (the specimen now shows `PageHeader` with a Filter control) |

Finance, intake and forms, and fleet had no `ResourceToolbar` call sites left.

### Records

The last seven `DetailHero` records moved onto `RecordDetail.Header`: custom module records (`m/[moduleKey]/[recordId]`), webhook endpoints, automation rules, teams and members in Settings, templates and release units. Edit on custom module records and webhook endpoints is now a primary descriptor. The other records keep their existing buttons (Use and the template menu, Who this affects) in a row under the header.

### Deletions (D07)

- `design-system/data/resource-toolbar.tsx` and `components/ui/components/resource-toolbar.tsx`, with their tests.
- `design-system/layout/floating-actions.tsx`.
- `components/ui/hooks/use-mobile.ts` and its barrel export. The sidebar reads `useIsCompact()` instead. The vendored `phone-list/phone-list-switch.tsx` and `hooks/use-hydrated.ts` went with it; nothing used them.
- `components/patterns/detail/` (`DetailHero` and its test).
- `theme/phone.css`: the old phone tab bar, collapsed title bar, floating capsule and page-column rules, which the adaptive shell replaced (Console's `phone.css` no longer has them). The page-column rule added top padding on phones to every page that declares a back target, on top of the adaptive top bar's own reserve. Removing it fixes an extra gap at the top of those pages since Phase 3.

### Lint rule

`eslint.config.mjs` adds a `no-restricted-syntax` block for `src/design-system/**`: imports, re-exports and dynamic imports from `@/app/**`, `@/features/**` and `@/lib/**` (other than `@/lib/utils`), or the same folders by relative path, are errors. Eight older data components that read view preferences, the dashboard layout, outage copy and data-protection copy from `src/lib` are listed as exceptions (see Follow-up actions). A probe file importing `@/features/…` and `@/lib/client` got two errors and `@/lib/utils` none.

### My Work plan

PR 441, into `plan/my-work-and-inbox`: each of Briefs 01 and 04 to 09 gains an "Adaptive components" section naming the components it builds on; Brief 01's row and Brief 08's agent sheet point at `ResourceList` and an inspector `Overlay`; D16 follows this plan's D02 order (Console, then Projects, then the My Work UI phases; Invoice independently). Nothing else there changed.

### Tests

- `tests/ui/projects/adaptive/pages.spec.ts`: one signed-in smoke per group (Settings, Reports, Dashboards, Customers, Runs, AI catalog, Time, Docs, Finance, Intake and forms, Fleet, Agents, Design) checking the top bar's configuration and back button, the primary action, the adaptive checks and no sideways scroll at 320 wide. `signed-in.ts` skips them without `PROJECTS_E2E_STORAGE_STATE`; the two routes under a project also need `PROJECTS_E2E_PROJECT_ID`.
- Updated: `view-heading-pages.test.tsx` (on `PageHeader`), `runs-grid.test.tsx` (looks for the page header slot), `app-shell.test.tsx` (phone.css no longer styles the page column).

## Changed files

79 files: 65 changed, 2 added, 12 deleted (see the PR).

## Verification

| Check | Command | Result |
| --- | --- | --- |
| Brief's search | `rg -n "useIsMobile\|ResourceToolbar\|FloatingActions\|PhoneTitleBar" src` | Only two lines in `src/design-system/adaptive/SOURCE.md`, which record the deletions; no code or test |
| Tests near every changed page | `pnpm exec vitest run --config vitest.config.ts <changed folders>` | Pass, apart from files that fail at the base (below) |
| Whole unit suite | `pnpm exec vitest run --config vitest.config.ts` | 950 of 969 files, 6,447 of 6,470 tests pass. All 19 failing files are among the 22 that fail at the base commit (Phase 5 report); docs page, settings shared rules and time page now pass |
| Types | `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit -p tsconfig.json` | 1 error, the existing `cloudflare:workers` one |
| Lint | `pnpm exec eslint <61 changed source files> eslint.config.mjs` | 1 error and 1 warning, both present at the base: `delivery-outcome/run-outcome` in `project-runs-view.tsx` and an unused `FILTER_PARAMS` in `users-shell.tsx` |
| Browser specs | `pnpm exec playwright test tests/ui/projects/adaptive/pages.spec.ts` | Not run: no browser here, and no signed-in session |
| Screenshots | | Not taken, for the same reason |

## Deviations

- The Brief's Scope says to remove "the three `useIsMobile` callers". Projects had two left (the sidebar and the unused vendored phone list switch); the usage sheet moved in Phase 3.
- `ListDetailShell` stays: no page replaced it in this plan, so "where replaced" covers no file.
- Descriptions on converted headers render as screen-reader text, as in Phase 4, because `PageHeader` has no description slot.
- Most converted record pages keep their own buttons under the header instead of descriptors (see Records). Settings records without an Edit page keep their inline forms.
- The My Work plan lives on its own branch, so its update is a separate PR (441) rather than part of this one.

## Known limitations

- Browser specs and screenshots not run.
- Pages built on `DataTable` still draw their phone rows from `.ds-mrow` rules in `phone.css`, not from `ResourceList` (Phase 4's remaining list bodies).

## Follow-up actions

- Move the eight exempt data components' `src/lib` reads into props or into `src/design-system`, then drop the exceptions in `eslint.config.mjs`.
- Run the adaptive specs with a browser and a saved session, and take the screenshots.
- PROJ-983 can close when this phase merges.
