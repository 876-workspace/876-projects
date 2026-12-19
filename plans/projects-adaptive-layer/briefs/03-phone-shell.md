# Move the Projects shell onto the adaptive phone shell

Issue: PROJ-980 · Plan: Adaptive layer in 876 Projects, Phase 3 · Worker: Duet

## Objective

Projects on a phone has one top bar (back, title capsule, actions capsule, status slot), the adaptive dock and More navigation, and scrolls the document. Desktop keeps its sidebar. Every route has a top-bar configuration.

## Current code

- `src/components/shell/shell.tsx`, `mobile-dock.tsx`, `bottom-sheet.tsx`, `account-sheet.tsx`, `global-add.tsx`, `phone-search.tsx`, `shell-chrome.tsx`, `nav-config`, `sidebar.tsx`.
- `src/design-system/layout/app-shell.tsx`, `phone-title-bar.tsx`, `floating-actions.tsx`.
- The usage ring floats apart from the create button (PROJ-869).

## Scope

1. Write `plans/projects-adaptive-layer/research/phone-top-bar-survey.md` first (D08): every route under `src/app/(app)` with its configuration, actions and status slot. Use Console's survey in `reference/console-plan/research/` as the format.
2. Console `adaptive/shell/` → `src/design-system/adaptive/shell/`. Projects-specific configurations in `projects-top-bars.ts`.
3. `shell.tsx` renders `PhoneTopBar`, `PhoneDock`, `MoreNavigation` and `DockHost` on phones. The dock's destinations come from Projects' existing nav config. The global add becomes the top bar's create action; phone search opens from the top bar; the account sheet opens from More.
4. Phones scroll the document (Console D07). Search for code that scrolls the main element (`IntersectionObserver` roots, scroll restoration, `list-detail-shell`) and move it to the document first.
5. The usage ring goes in the status slot (fixes PROJ-869).
6. Delete `mobile-dock.tsx`, `bottom-sheet.tsx` and `phone-title-bar.tsx` once nothing imports them, with their tests (D07). Pages still using `FloatingActions` or `ResourceToolbar` keep working; they move in Phases 4 to 6.
7. Gallery shell section and Console `shell.spec.ts` → `tests/ui/projects/adaptive/`.

## Requirements

- Existing shell tests (`mobile-dock.test.tsx`, `account-sheet.test.tsx`, `global-add.test.tsx`, `sidebar.test.tsx`, `settings-nav.test.tsx`) are rewritten for the new shell, not deleted without replacement.
- 200% text and reduced motion hold.

## Constraints

- Branch from the previous phase branch (Phase 1 from `feat/projects-adaptive-layer`) as `feat/projects-adaptive-layer-<n>-<slug>`; open one PR into the previous phase branch. Do the work yourself; never delegate to Claude Code or another agent. Work straight through without stopping for updates.
- Read `plan.md`, every file in `decisions/`, and the Console Decisions and matching Console Brief in `reference/console-plan/` first. This plan's Decisions win over the Console ones; say so in the report when they disagree.
- The Console source is 876-workspace/876 at `e846551a3`. If you cannot read that repository, the file contents you need are described in `reference/console-plan/`; report any file you could not obtain instead of inventing it.
- Copied files keep Console's names, exports and props. Every intended difference goes in `src/design-system/adaptive/SOURCE.md` (D03).
- Keep the Projects look: no token value changes (D04).
- pnpm only. No compatibility aliases, re-exports, deprecated routes or version fields. Delete what you replace (D07).
- Conventional commits. No AI attribution trailers.

## Verification

Run and paste real output in the report:

- the Vitest files you added or changed: `pnpm exec vitest run --config vitest.config.ts <files>`
- `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit -p tsconfig.json`
- `pnpm exec eslint <changed files>`
- the gallery browser specs for the parts this phase touched
- 390×844 and 1440×900 screenshots, light and dark, of every changed page or gallery section, attached to the PR

## Out of scope

List and record page bodies.

## Deliverables

- The PR described in Constraints.
- `plans/projects-adaptive-layer/reports/03-phone-shell.md`, with Summary, Changes, Changed files, Verification (table), Deviations, Known limitations and Follow-up actions. If the phase stops partway, write an interrupted report listing what remains by route.
