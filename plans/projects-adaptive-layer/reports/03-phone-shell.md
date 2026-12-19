# Phone shell report

Issue: PROJ-980 · Plan: Adaptive layer in 876 Projects, Phase 3 · Worker: Duet

## Summary

Projects on a phone now uses the adaptive shell: one top bar (round back, title capsule, actions capsule with a status slot), the adaptive dock with Search beside it, More as a sheet with the account row, and document scroll. Every route has a top-bar configuration from a survey, kept in code in `projects-top-bars.ts`. The usage ring sits in the top bar's status slot (PROJ-869). The old mobile dock, bottom sheet, phone title bar and floating global add are deleted. Desktop keeps its sidebar.

## Changes

- **Survey** (`research/phone-top-bar-survey.md`, D08): all 214 routes under `src/app/(app)` with their configuration, back target, actions, status slot and the components later phases replace. The table is the output of `resolveProjectsTopBar`, so it matches the code.
- **Projects top bars** (`adaptive/shell/projects-top-bars.ts`, new): `resolveProjectsTopBar(pathname)` and `projectsParentRoute(pathname)` with Projects' route tables, following Console's rules (root lists, pushed pages, form segments, records and their tabs, routes without UI, parent overrides and labels). Console's `resolve-top-bar.ts` stays a clean copy (D03).
- **Phone shell** (`components/shell/phone-shell.tsx`, new): renders `PhoneTopBar` (with `resolveProjectsTopBar` as its defaults), `PhoneDock`, `MoreOverlay` with `MoreNavigation`, and `AccountSheet`. Dock destinations come from the existing navigation (`splitDockEntries` and `dockLabel` moved here unchanged). More adds an Activity group for Triage and Notifications when the navigation lacks them. Search stays beside the dock.
- **Shell create actions**: with global add on, the shell publishes `shellCreateActions(createActions)` to the top bar outermost: New issue as the primary, New project in the `⋯` menu. A page that publishes its own actions replaces them. The floating global add (`global-add.tsx`) and the unused contextual primary action store (`primary-action.ts`) are deleted; the post feed's New post moved onto the top bar as a command action, and a post thread publishes no actions.
- **Usage ring** (PROJ-869): on phones it is the top bar's status, shown on configurations with a status slot; on wider screens it stays in the content row beside the timer. The usage sheet is now an adaptive `Overlay` (`picker`): a sheet at 62% height, draggable to full, on phones and a popover anchored to the ring elsewhere.
- **Shell** (`components/shell/shell.tsx`): `ActionCommandsProvider`, `PhoneActionsRegistry` and `PageChromeProvider` around the app shell, `DockHost` around the page column, and the phone shell at the top of `AppShellMain`, before the page, as in Console.
- **Document scroll** (Console D07): `layout/app-shell.tsx` copied from Console. On compact the document scrolls, `<main>` has no top padding (the top bar's reserve is in flow) and its bottom clears the dock; medium and expanded keep `<main>` as the scroller. Projects already scrolled the document below 768 px, so the search for code that scrolls `[data-console-main]` found only `phone-title-bar.tsx`, which is deleted.
- **Account sheet**: an adaptive `Overlay` (`inspector`, a full-height sheet at every width), opened by state. The phone shell opens it from More; the Settings index account card opens it the same way.
- **Product name copy**: three copied strings changed from "Console" to "Projects" (dock label, More's description, access state contact), recorded in `SOURCE.md`.
- **Gallery**: Shell section with Console's six fixture pages, using Projects destinations. `shell.spec.ts` copied.
- **Deleted** (D07): `components/shell/mobile-dock.tsx`, `bottom-sheet.tsx`, `global-add.tsx`, `primary-action.ts`, `design-system/layout/phone-title-bar.tsx` and its test.

## Changed files

- New: `src/components/shell/phone-shell.tsx`, `phone-shell.test.tsx` (rewrite of `mobile-dock.test.tsx`), `shell-create-actions.test.tsx` (replaces `global-add.test.tsx`), `src/design-system/adaptive/shell/projects-top-bars.ts` and test, `src/app/dev/adaptive/_sections/shell-section.tsx`, `tests/ui/projects/adaptive/shell.spec.ts`, `plans/projects-adaptive-layer/research/phone-top-bar-survey.md`
- Changed: `src/components/shell/shell.tsx`, `account-sheet.tsx`, `account-sheet.test.tsx`, `src/app/(app)/settings/_components/settings-nav.tsx`, `src/design-system/layout/app-shell.tsx`, `app-shell.test.tsx`, `src/features/usage/usage-control.tsx`, `usage-sheet.tsx`, `usage-sheet.test.tsx`, `src/features/collaboration/components/post-feed.tsx`, `src/design-system/adaptive/shell/phone-dock.tsx`, `more-navigation.tsx`, `src/design-system/adaptive/states/list-states.tsx`, `src/design-system/adaptive/SOURCE.md`, `src/app/dev/adaptive/page.tsx`, `sections.ts`
- Deleted: `src/components/shell/mobile-dock.tsx`, `bottom-sheet.tsx`, `global-add.tsx`, `primary-action.ts`, `src/design-system/layout/phone-title-bar.tsx`, `phone-title-bar.test.tsx`

## Verification

| Check | Result |
| --- | --- |
| `pnpm exec vitest run --config vitest.config.ts src/components/shell src/design-system/layout "src/app/(app)/settings/_components" src/features/usage src/features/collaboration/components/post-feed.test.tsx src/design-system/adaptive src/design-system/theme` | Passed: 47 files, 474 tests |
| Shell tests named in the Brief | `phone-shell.test.tsx` (rewritten `mobile-dock.test.tsx`), `account-sheet.test.tsx` (now drives a controlled sheet), `shell-create-actions.test.tsx` (replaces `global-add.test.tsx`), `sidebar.test.tsx` and `settings-nav.test.tsx` (pass unchanged: the sidebar is desktop only and the settings navigation's contract did not change) |
| `src/features/collaboration` (whole folder) | 29 of 30 files pass; `post-body.test.tsx` fails on `main` too (its mock lacks `followsClient`) |
| `NODE_OPTIONS=--max-old-space-size=4096 pnpm exec tsc --noEmit -p tsconfig.json` | 1 error, the same as on `main`: `cloudflare:workers` types |
| `pnpm exec eslint <changed files>` | 0 errors, 2 warnings that were already in `account-sheet.tsx` (`window.location.assign` after sign-out and org switch) |
| Gallery browser spec (`shell.spec.ts`), 200% text and reduced motion checks | Not run: no browser in this session. Both checks are in `shell.spec.ts` and `support.ts` |
| Screenshots 390×844 and 1440×900, light and dark | Not taken: no browser in this session |

## Deviations

- The Brief says phone search opens from the top bar. Console's shell, which this plan copies (D06), keeps Search as the round button beside the dock (`PhoneDock`'s `search` slot), so Projects does too. `PhoneSearch` is unchanged; a page can still offer a Search action through `openSearchAction`, and wiring that command to `PhoneSearch` is left for the page that first needs it.
- The adaptive shell module itself was copied in Phase 2 (see that report).
- The global add's create menu is now the top bar's primary and `⋯` menu, and it shows only where the configuration shows actions (lists and records), not on forms and settings pages. Its labels read "New issue" and "New project".
- The usage popover is 320 px wide (the `picker` popover token) instead of 360 px, and the phone sheet drags to full height instead of having a Show more button.
- More's Triage and Notifications counts are in the row title ("Triage (3)") instead of a red pill, because `MoreNavigation` rows have no badge.
- `useIsMobile` lost one caller: the usage sheet now uses `useIsCompact`.
- Added after review: `design-system/layout/page.tsx` now matches Console, so `PageBack` only declares the back target to the top bar. Before, it also drew a fixed round back button on phones, which showed a second back button beside the top bar's. The unused `.ds-back` rule is gone from `phone.css`, and four page tests now render inside `PhoneShellHarness` to find the back link in the top bar.

## Known limitations

- The status slot is given the usage control element even before the summary loads, so the capsule may show an empty status area for a moment on phones while the ring renders nothing.
- Browser specs and screenshots not run (no browser).
- Pages still using `FloatingActions` and `ResourceToolbar` keep working; they move in Phases 4 to 6.

## Follow-up actions

- Run `pnpm exec playwright test tests/ui/projects/adaptive/shell.spec.ts` and take the screenshots on a machine with browsers.
- PROJ-869 can close when this phase merges.
