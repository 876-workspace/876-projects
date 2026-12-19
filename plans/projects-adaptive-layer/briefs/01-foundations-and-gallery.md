# Port the adaptive foundations and gallery into Projects

Issue: PROJ-978 · Plan: Adaptive layer in 876 Projects, Phase 1 · Worker: Duet

## Objective

Projects has Console's environment detection, the adaptive styles, the vendored shared modules the layer needs, a development gallery and phone browser tests. No Projects page changes yet.

## Scope

- Console `apps/console/src/design-system/adaptive/environment/` (all files and tests) → `src/design-system/adaptive/environment/`.
- Console `design-system/adaptive/states/` → `src/design-system/adaptive/states/`.
- Console `design-system/theme/adaptive.css` and `phone-screens.css` → `src/design-system/theme/`, imported where Projects imports `phone.css`.
- Vendored modules (D05): `@876/ui/phone-list`, `@876/ui/views/record-collection-navigation` and its imports, `@876/ui/tab-bar`, `@876/ui/lib/list-view` → `src/components/ui/`. Add icons missing from `src/components/ui/icons.ts`.
- The environment provider and `environment-script` mounted in the Projects root layout, seeded by `resolve-initial-environment` on the server (Console D03).
- Console `app/dev/adaptive/` gallery → `src/app/dev/adaptive/`, development only, no login, fixture data. This phase shows the environment and states sections; later phases add theirs.
- Playwright phone projects (Android Chrome 390×844, iOS WebKit 390×844, desktop Chromium 1440×900) and Console `tests/ui/console/adaptive/environment.spec.ts` and `support.ts` → `tests/ui/projects/adaptive/`. First find how `tests/ui/projects/public.spec.ts` runs today and add to that setup.
- `src/design-system/adaptive/SOURCE.md` (D03) with the source commit, the vendored modules and every import rewrite.

## Requirements

1. Token reconciliation (D04): list every CSS variable `adaptive.css` and `phone-screens.css` read. For each one missing in Projects' `tokens.css`, add it with the value Projects' nearest existing token has, and record it in `SOURCE.md`. Change no existing token value.
2. `useSizeClass()` and the data attributes work on the server render and the first client render without a flash (Console D03).
3. `useIsMobile` stays in place in this phase; it is removed when its three callers move (Phase 6).
4. `no-raw-colours.test.ts` and `theme-tokens.test.ts` pass with the new CSS.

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

Overlays, actions, shell, lists and record pages (Phases 2 to 5). Any page under `src/app/(app)`.

## Deliverables

- The PR described in Constraints.
- `plans/projects-adaptive-layer/reports/01-foundations-and-gallery.md`, with Summary, Changes, Changed files, Verification (table), Deviations, Known limitations and Follow-up actions. If the phase stops partway, write an interrupted report listing what remains by route.
