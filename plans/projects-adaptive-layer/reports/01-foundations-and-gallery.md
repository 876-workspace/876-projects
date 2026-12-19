# Adaptive foundations and gallery report

Issue: PROJ-978 · Plan: Adaptive layer in 876 Projects, Phase 1 · Worker: Duet

## Summary

Projects now has Console's environment detection, the list states, the adaptive styles and the shared modules the layer needs, all copied from 876-workspace/876 at `e846551a3`. `<html>` carries `data-size`, `data-input`, `data-display` and `data-perf` before first paint, and the signed-in layout seeds `useSizeClass()` from the server so the first render matches. A development gallery at `/dev/adaptive` shows the environment and the list states, and a root Playwright config adds phone projects. No Projects page changed.

## Changes

- **Environment** (`src/design-system/adaptive/environment/`): copied unchanged. `EnvironmentScript` sits in the root `<head>` beside `ThemeScript`; `EnvironmentProvider` wraps the signed-in `Shell`, seeded by `resolveInitialEnvironment()`, which runs in parallel with `getFeatures()`.
- **States** (`src/design-system/adaptive/states/`): copied, with the D05 import rewrites.
- **Styles**: `theme/adaptive.css` and `theme/phone-screens.css` copied unchanged and imported after `phone.css` in `app/globals.css`, in Console's order.
- **Tokens** (D04): the two stylesheets read 70 `--console-*` tokens that Projects lacked. They were added to `tokens.css`. Colours are built from existing Projects tokens (`--console-raised`, `--console-radius-modal`); `--console-topbar-h` and `--console-topbar-title-gap` point at Projects' `--console-phone-bar-height` and `--console-phone-title-gap`; the rest are sizes and timings with Console's values. No existing value changed. `SOURCE.md` lists them.
- **Vendored modules** (D05): `phone-list/`, `tab-bar/` and `views/record-collection-navigation.tsx` from `@876/ui`, plus the four files they import that Projects lacked (`use-long-press`, `use-hydrated`, `collection-state`, `collection-params`). `styles.css` imports `tab-bar.css`. Projects keeps its own `lib/list-view.ts` (a superset of Console's) and `icons.ts`; the layer's icons already exist there.
- **Gallery** (`src/app/dev/adaptive/`): development only, no session, fixture copy. Environment section copied from Console; a States section shows every list state.
- **Browser tests**: `playwright.config.ts` at the repository root with `projects-desktop-chromium` (1440×900), `projects-phone-android` and `projects-phone-ios` (390×844, adaptive specs only), and a `pnpm dev:web` web server. Console's `support.ts` and `environment.spec.ts` copied to `tests/ui/projects/adaptive/`. `tests/ui/support/accessibility.ts` copied from the monorepo, which `public.spec.ts` already imported but which did not exist.
- **`SOURCE.md`** (D03): source commit, sync steps, copied and vendored modules, import rewrites, intended differences and the token additions.
- **`tokens.json`**: the eight text tokens now record Projects' font-size scale, as `tokens.css` defines them.

## Changed files

- `src/design-system/adaptive/environment/*` (16 files, new)
- `src/design-system/adaptive/states/*` (3 files, new)
- `src/design-system/adaptive/SOURCE.md` (new)
- `src/design-system/theme/adaptive.css`, `phone-screens.css` (new)
- `src/design-system/theme/tokens.css`, `tokens.json`
- `src/app/globals.css`, `src/app/layout.tsx`, `src/app/(app)/layout.tsx`
- `src/components/ui/phone-list/*` (14 files, new), `src/components/ui/tab-bar/*` (8 files, new), `src/components/ui/views/record-collection-navigation.tsx` (new)
- `src/components/ui/components/use-long-press.ts`, `hooks/use-hydrated.ts`, `lib/collection-state.ts`, `lib/collection-params.ts` (new)
- `src/components/ui/styles.css`
- `src/app/dev/adaptive/page.tsx`, `sections.ts`, `_sections/environment-section.tsx`, `_sections/states-section.tsx` (new)
- `playwright.config.ts`, `tests/ui/support/accessibility.ts`, `tests/ui/projects/adaptive/support.ts`, `environment.spec.ts` (new)

## Verification

| Check | Result |
| --- | --- |
| `pnpm exec vitest run --config vitest.config.ts src/design-system/adaptive src/components/ui/phone-list src/components/ui/tab-bar src/design-system/theme` | Passed: 17 files, 263 tests |
| `no-raw-colours.test.ts`, `theme-tokens.test.ts` | Passed. `theme-tokens.test.ts` had 7 failures on `main` (text tokens in `tokens.json` lacked the font-size scale); fixed in `tokens.json` |
| `NODE_OPTIONS=--max-old-space-size=4096 pnpm exec tsc --noEmit -p tsconfig.json` | 1 error, the same as on `main`: `src/lib/auth/shared-session-cache.ts` cannot find `cloudflare:workers` |
| `pnpm exec eslint <changed files>` | 0 errors, 4 warnings (unused imports in the vendored `collection-state.ts`, kept as Console's file) |
| Gallery browser specs (`environment.spec.ts`) | Not run: this cloud session has no browser |
| Screenshots 390×844 and 1440×900, light and dark | Not taken: no browser in this session |
| GitHub Actions | Not relied on: checks run locally |

## Deviations

- The Brief and `plan.md` say Phase 1 copies the Console Decisions into `reference/console-decisions/` (D06). The planning commit already placed them in `reference/console-plan/decisions/`, so no second copy was made.
- The States gallery section is Projects-only for now; Console shows list states inside its lists section, which arrives here in Phase 4.
- `tokens.json` was changed to make `theme-tokens.test.ts` pass, as the Brief requires. Only the recorded values changed, to what `tokens.css` already says; no CSS value changed.
- `phone-screens.css` applies to existing Projects phone list and record screens (it targets `list-detail-shell`, `phone-record-list` and `view-heading` slots). This is what the Brief asks for; it changes list spacing on phones to Console's.

## Known limitations

- Playwright specs and screenshots were not run: the session has no browser. `public.spec.ts` and the new specs run with `pnpm exec playwright test` once the browsers are installed.
- `useIsMobile` stays (Requirement 3). The vendored `phone-list/phone-list-switch.tsx` also uses `components/ui/hooks/use-mobile`; Phase 6 must account for that caller when it removes `useIsMobile`.

## Follow-up actions

- Run `pnpm exec playwright test --grep environment` and take the gallery screenshots on a machine with browsers.
- Repository note: `AGENTS.md` names raheemja/876-projects as the source of truth and calls 876-workspace/876-projects retired, but the plan branch and the earlier plan PRs live in 876-workspace/876-projects, so this phase was pushed there.
