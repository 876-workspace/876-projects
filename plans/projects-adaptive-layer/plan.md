# Adaptive layer in 876 Projects

Project: PROJ
Issue: PROJ-902
Goal: Adaptive layer in 876 Projects (`projects-adaptive-layer`)

## Summary

876 Projects moves onto the adaptive component layer that Console built in CON-147 (merged in 876-workspace/876 #1762, deployed 2026-12-15). Projects keeps its own copy of the layer in `src/design-system/adaptive/` and imports nothing new from the 876 monorepo (D01). After this plan, Console and Projects have the same component structure: the same environment detection, overlays, action descriptors, page header, phone shell, resource lists and record pages. A later visual redesign can then be made once in Console and copied into Projects file for file.

This plan changes structure and behaviour, not the look. Projects keeps its current tokens and colours (D04). The redesign is separate work.

Owner direction, 2026-12-19: keep copying rather than share a package; plan PROJ-902 in full. Planned from `origin/main` `39e441505` (raheemja/876-projects). Console source pinned at 876-workspace/876 `origin/main` `e846551a3` (D03).

## What exists today (verified 2026-12-19)

- **Console layer**: `apps/console/src/design-system/adaptive/` in 876-workspace/876, about 9,700 lines in `environment/`, `overlay/`, `actions/`, `page-header/`, `form/`, `shell/`, `resource-list/`, `record-detail/`, `states/` and `pwa/`. Its styles are `design-system/theme/adaptive.css` (1,366 lines) and `phone-screens.css`. Its development gallery is `apps/console/src/app/dev/adaptive/`, with Playwright specs in `tests/ui/console/adaptive/`. The Console plan (`plans/adaptive-console/plan.md` at commit `042d6cbb7`) describes its architecture and per-page playbook.
- **What the Console layer imports from outside Console**: `@876/ui/icons`, `@876/core/utils`, `@876/ui/phone-list`, `@876/ui/views/record-collection-navigation`, `@876/ui/tab-bar`, `@876/ui/lib/list-view`, and three Console action files under `app/(app)/{users,orgs,apps}/_lib/` (used by tests and common actions). Projects has its own copy of part of `@876/ui` in `src/components/ui/` (including `icons.ts` and `lib/`) but not `phone-list`, `views` or `tab-bar`.
- **Projects design system**: `src/design-system/` with `data`, `forms`, `insights`, `layout`, `navigation`, `overlays`, `primitives` and `theme`. It started as a copy of Console's and has drifted: `tokens.css` differs by 196 lines, `phone.css` by 363, and 51 files in `data/` differ or exist on one side only.
- **Projects shell**: `src/components/shell/` (`shell.tsx`, `mobile-dock.tsx`, `bottom-sheet.tsx`, `account-sheet.tsx`, `global-add.tsx`, `phone-search.tsx`, `sidebar.tsx`) plus `src/design-system/layout/phone-title-bar.tsx`, `floating-actions.tsx` and `list-detail-shell.tsx`.
- **Pages to move**: 233 `page.tsx` files under `src/app`. Outside the design system, 67 files use `ResourceToolbar`, 22 use `DataTable`, 26 use `DropdownMenu`, 14 use `AlertDialog`, 3 use `useIsMobile` and 1 uses `PhoneTitleBar`.
- **PWA**: Projects already has a service worker registration (`src/components/ui/components/service-worker-registration.tsx`), an update hook (`src/components/ui/announcements/use-app-update.ts`) and an install guide (`src/app/(app)/install/`).
- **Browser tests**: Projects has `tests/ui/projects/public.spec.ts` only. There is no `playwright.config.ts` at the repository root on `main`; the Phase 1 Brief has the worker confirm how `tests/ui` runs before adding phone projects.

## Decisions

| File | Decision | Status |
| --- | --- | --- |
| [D01](decisions/D01-projects-keeps-its-own-copy.md) | Projects keeps its own copy of the adaptive layer | Agreed (owner, 2026-12-19) |
| [D02](decisions/D02-starts-after-console-not-invoice.md) | Projects adoption starts after Console, not after Invoice | Recommended default |
| [D03](decisions/D03-pinned-source-and-sync-record.md) | The copy is pinned to a Console commit and every sync is recorded | Recommended default |
| [D04](decisions/D04-structure-now-look-later.md) | Structure is ported now and the Projects look is kept | Recommended default |
| [D05](decisions/D05-shared-ui-dependencies-are-vendored.md) | The layer's `@876/ui` and `@876/core` imports are vendored into Projects | Recommended default |
| [D06](decisions/D06-console-decisions-apply.md) | Console's adaptive Decisions apply to Projects unchanged | Recommended default |
| [D07](decisions/D07-old-components-are-deleted.md) | Old Projects shell and list components are deleted, not wrapped | Agreed (repository rule: no compatibility code before launch) |
| [D08](decisions/D08-projects-top-bar-survey.md) | Every Projects route gets a top-bar configuration from a survey | Recommended default |

## Phases

| Phase | Name | Issue | Brief | Depends on |
| --- | --- | --- | --- | --- |
| Phase 1 | Adaptive foundations and gallery in Projects | PROJ-978 | [01-foundations-and-gallery.md](briefs/01-foundations-and-gallery.md) | none |
| Phase 2 | Overlays, actions, page header and form helpers | PROJ-979 | [02-overlays-actions-and-page-header.md](briefs/02-overlays-actions-and-page-header.md) | 1 |
| Phase 3 | Projects phone shell on the adaptive layer | PROJ-980 | [03-phone-shell.md](briefs/03-phone-shell.md) | 2 |
| Phase 4 | Adaptive resource lists and core work lists | PROJ-981 | [04-resource-lists-and-work-lists.md](briefs/04-resource-lists-and-work-lists.md) | 3 |
| Phase 5 | Adaptive record pages | PROJ-982 | [05-record-pages.md](briefs/05-record-pages.md) | 4 |
| Phase 6 | Remaining pages, deletions and boundary lint | PROJ-983 | [06-remaining-pages-and-deletions.md](briefs/06-remaining-pages-and-deletions.md) | 5 |
| Phase 7 | PWA prompts and field performance data | PROJ-984 | [07-pwa-and-performance.md](briefs/07-pwa-and-performance.md) | 3 |
| Phase 8 | Projects adaptive layer guide | PROJ-985 | [08-documentation.md](briefs/08-documentation.md) | 6 and 7 merged to `main` |


## Architecture

The layers match Console's (`plans/adaptive-console/plan.md`, Architecture):

```text
L6  Route pages          src/app/(app)/**            server components: data, permissions, actions[]
L5  Page compositions    adaptive/page-header, adaptive/resource-list, adaptive/record-detail
L4  Shell                adaptive/shell: PhoneTopBar, PhoneDock, MoreNavigation, DockHost
L3  Adaptive patterns    adaptive/overlay, adaptive/actions, adaptive/form
L2  Primitives           design-system/overlays, primitives, forms
L1  Foundations          theme/tokens.css, adaptive/environment, theme/adaptive.css
```

- `src/design-system/**` never imports `src/app/**`, `src/features/**` or `src/lib/**` except the vendored `src/components/ui/**` (D05). Phase 6 adds the lint rule.
- File names, export names and props match Console's exactly, so later syncs are a diff and not a rewrite (D03).

## Per-page playbook (Phases 4 to 6)

Console's playbook applies (`plans/adaptive-console/plan.md`, Per-page playbook). For each route:

1. Keep `page.tsx` and `layout.tsx` server components; list the client islands.
2. Replace `ResourceToolbar` with `PageHeader`; build `PageAction[]` on the server; move handlers into `useActionCommands`.
3. Set the page's top-bar configuration from the D08 survey.
4. Replace ad hoc `Dialog`, `Sheet`, `BottomSheet`, `AlertDialog` and `DropdownMenu` page actions with `Overlay` and an intent.
5. Replace `DataTable` lists with `ResourceList` and give the resource a phone row definition.
6. Remove `useIsMobile`, paired `md:hidden` and `max-md:hidden` trees and arbitrary pixel values.
7. Make `loading.tsx` match the final geometry; take empty, no-results, error and access states from `adaptive/states`.
8. Forms use `FormActions` and `useUnsavedChanges`.
9. Screenshot at 390×844 and 1440×900, light and dark.

## Delivery method

- Duet (cloud Claude) implements one phase per session from the Brief on the integration branch `feat/projects-adaptive-layer`. It does the work itself and never delegates. Phase branches are `feat/projects-adaptive-layer-<n>-<slug>`, stacked, one PR each. If Duet is unavailable: Codex Sol medium, then claude2 or claude3 Sonnet.
- Phase 7 touches different files from Phases 4 to 6 and may run in parallel once Phase 3 merges.
- The orchestrator reviews each phase diff in full, re-runs the Brief's checks, compares screenshots, merges into the integration branch, updates `runbook.md` and re-imports the plan.
- One PR from `feat/projects-adaptive-layer` to `main` after Phases 1 to 7. Phase 8 (documentation) after that merge, by Gemini Hydrogen or a free model.
- One Projects deploy at the end, by the Projects release owner.

## Risks

- **Size**: 67 `ResourceToolbar` and 22 `DataTable` call sites. Phases 4 and 6 list routes by group so a session can stop and report partial completion, and the next session resumes from the report.
- **Drift between the copies**: Projects' design system has diverged from Console's (see What exists today). Phase 1 reconciles only what the layer needs; it does not merge the two design systems wholesale.
- **Document scroll on phones** (Console D07) touches every page. Search for code that scrolls `[data-console-main]` or the Projects main element before switching.
- **My Work plan**: Briefs 01 and 04 to 09 of `plans/my-work-and-inbox` name components that this plan replaces. Phase 6 updates them (D16 of that plan).
- **Public repository**: Projects is AGPL-3.0. Copying Console code into it publishes that code. The owner agreed to copying (D01); the layer is brand-neutral.
- **No signed-in browser tests**: the `/dev/adaptive` gallery with fixture data carries the browser tests; real pages are checked by hand on a phone at review.

## Verification

Each phase:

- scoped Vitest files for the changed modules: `pnpm exec vitest run --config vitest.config.ts <files>`
- `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit -p tsconfig.json`
- `pnpm exec eslint <changed files>`
- the gallery specs added in Phase 1, for the parts the phase touched
- 390×844 and 1440×900 screenshots, light and dark, of every changed page

Before the PR to `main`: `pnpm typecheck` once, and `rg -n "useIsMobile|ResourceToolbar|FloatingActions|PhoneTitleBar" src` returns nothing outside tests that assert their absence.
