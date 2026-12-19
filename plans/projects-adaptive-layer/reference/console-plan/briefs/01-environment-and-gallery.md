# Build screen size, input and performance detection for Console

Phase 1 · Issue CON-148 · Plan `plans/adaptive-console/plan.md` · Decisions D01, D03, D09, D10 · Depends on nothing.

## Objective

Give Console an environment model whose first HTML is already right for phones: size class (`compact` / `medium` / `expanded`), input (`touch` / `pointer`), display (`browser` / `standalone`) and performance tier (`full` / `lite`), exposed as `data-*` attributes on `<html>`, Tailwind variants, and a `useSizeClass()` hook seeded by a server hint. Move every Console `useIsMobile` call to it. Add the native-feel base CSS, the viewport fields, a measured baseline, and the `/dev/adaptive` gallery with phone Playwright projects that every later phase extends. No visible change on desktop.

## How to work

- Branch `feat/adaptive-console-1-environment` from the latest `feat/adaptive-console`. PR into `feat/adaptive-console`, title `feat(console): screen size, input and performance detection`.
- pnpm only. Conventional commits. Do the whole phase yourself; do not delegate or start other agents.
- Read first: `plans/adaptive-console/reference/console-code-inventory.md` §1–§4, D03, D09, D10, and `apps/console/node_modules/next/dist/docs/` pages for `headers`, `cookies`, `viewport` and `generateViewport` (Next 16.3: `headers()` and `cookies()` are async).

## Current code

| File | Today |
| --- | --- |
| `packages/ui/src/hooks/use-mobile.ts` | `useIsMobile()`; server snapshot `false`. Shared with Invoice: **do not change it.** |
| `apps/console/src/design-system/data/view-heading.tsx:129` | `const isPhone = useIsMobile()`: view menu as phone sheet |
| `apps/console/src/design-system/views/filter-panel.tsx:79` | phone: full-height `Sheet`; desktop: inline section |
| `apps/console/src/design-system/data/data-table-settings.tsx:57` | phone branch |
| `apps/console/src/design-system/layout/list-detail-shell.tsx:187` | unmounts toolbar on phone when a record is open |
| `apps/console/src/features/crm/components/customers-toolbar.tsx:25` | phone branch |
| `apps/console/src/app/layout.tsx` | `viewport = { width, initialScale, themeColor }`; `<head><ThemeScript/></head>` |
| `apps/console/src/app/(app)/layout.tsx` | authenticated layout; renders `<Shell>` |
| `apps/console/src/app/dev/dashboard-preview/page.tsx` | pattern for a dev-only, no-login gallery (`if (process.env.NODE_ENV !== 'development') notFound()`) |
| `playwright.config.ts` (repo root) | Console projects: desktop Chromium, Firefox, WebKit; `tests/ui/console/*.spec.ts`; web server runs `next dev` with an unreachable database |
| `apps/console/src/design-system/theme/tokens.css`, `tokens.json`, `theme-tokens.test.ts` | tokens; the test fails when CSS and JSON disagree |

## Target

### Files

```
apps/console/src/design-system/adaptive/environment/
  types.ts
  breakpoints.ts                       SIZE_BREAKPOINTS = { medium: 768, expanded: 1024 } and sizeClassForWidth(w)
  resolve-initial-environment.ts       server only ('server-only' import)
  environment-script.tsx               inline <script> for <head>
  environment-provider.tsx             'use client'; context with the server hint
  use-size-class.ts                    'use client'
  use-environment.ts                   'use client'; input, display, perf, reducedMotion
  *.test.ts(x)
apps/console/src/design-system/theme/adaptive.css     variants + base CSS (imported from globals.css after phone.css)
apps/console/src/app/dev/adaptive/page.tsx             gallery shell, development only
apps/console/src/app/dev/adaptive/_sections/environment-section.tsx
tests/ui/console/adaptive/environment.spec.ts
plans/adaptive-console/reports/01-environment-and-gallery.md
plans/adaptive-console/research/baseline.md
```

### Types

```ts
// adaptive/environment/types.ts
export type SizeClass = 'compact' | 'medium' | 'expanded'
export type InputModality = 'touch' | 'pointer'
export type DisplayMode = 'browser' | 'standalone'
export type PerfTier = 'full' | 'lite'
export type InitialEnvironment = { size: SizeClass; input: InputModality }
export const ENV_SIZE_COOKIE = '876_env_size'
export const ENV_PERF_COOKIE = '876_perf'   // 'lite' when the user chose Reduce visual effects (Phase 9)
```

### Server hint

```ts
// adaptive/environment/resolve-initial-environment.ts
import 'server-only'
import { cookies, headers } from 'next/headers'
export async function resolveInitialEnvironment(): Promise<InitialEnvironment> {
  const saved = (await cookies()).get(ENV_SIZE_COOKIE)?.value
  const h = await headers()
  const ua = h.get('user-agent') ?? ''
  const phone = h.get('sec-ch-ua-mobile') === '?1' || /iPhone|Android.+Mobile|Mobile Safari/i.test(ua)
  const size = isSizeClass(saved) ? saved : phone ? 'compact' : 'expanded'
  const input = phone || /iPad|Android/i.test(ua) ? 'touch' : 'pointer'
  return { size, input }
}
```

Call it in `app/(app)/layout.tsx` (already dynamic) and wrap the shell in `<EnvironmentProvider initial={…}>`. Do not call it in the root layout (public pages must stay cacheable).

### Inline script

`EnvironmentScript` renders one small inline `<script>` in the root layout `<head>` next to `ThemeScript` (same mechanism, so the existing CSP already allows it). It sets on `document.documentElement`:

| Attribute | Rule |
| --- | --- |
| `data-size` | `innerWidth < 768` → `compact`; `< 1024` → `medium`; else `expanded` |
| `data-input` | `matchMedia('(pointer: coarse)').matches` → `touch`, else `pointer` |
| `data-display` | `matchMedia('(display-mode: standalone)').matches || navigator.standalone` → `standalone`, else `browser` |
| `data-perf` | `lite` when `navigator.connection?.saveData`, `navigator.deviceMemory <= 4`, or cookie `876_perf=lite`; else `full` |

It also writes `876_env_size` (`path=/; max-age=31536000; samesite=lax`). `<html>` already has `suppressHydrationWarning`. A client effect in `EnvironmentProvider` keeps `data-size`, `data-input` and `data-display` current on resize and media changes (`matchMedia` listeners), and refreshes the cookie when the size class changes.

### Hook

```ts
export function useSizeClass(): SizeClass {
  const initial = useContext(EnvironmentInitialContext)?.size ?? 'expanded'
  return useSyncExternalStore(subscribeToSize, readSizeFromWindow, () => initial)
}
export const useIsCompact = () => useSizeClass() === 'compact'
```

`subscribeToSize` listens to `matchMedia('(max-width: 767.98px)')` and `matchMedia('(max-width: 1023.98px)')`. Outside the provider (tests, `/dev`), the server snapshot is `expanded`.

### Replace `useIsMobile`

Change the five Console call sites to `useIsCompact()` from `@/design-system/adaptive/environment/use-size-class`. Behaviour stays the same except that phones now get the phone branch in the server HTML. Update their tests to wrap in `EnvironmentProvider` where the phone branch is tested.

### Tailwind variants and base CSS (`theme/adaptive.css`)

```css
@custom-variant compact (&:where([data-size="compact"], [data-size="compact"] *));
@custom-variant medium (&:where([data-size="medium"], [data-size="medium"] *));
@custom-variant touch (&:where([data-input="touch"], [data-input="touch"] *));
@custom-variant standalone (&:where([data-display="standalone"], [data-display="standalone"] *));
@custom-variant lite (&:where([data-perf="lite"], [data-perf="lite"] *));

@layer base {
  html { -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
  :where(a, button, [role='button'], input, select, textarea, summary, label) { touch-action: manipulation; }
  :where([data-console-ds]) :where(button, [role='button'], a) { -webkit-tap-highlight-color: transparent; }
  html[data-input='touch'] :where(input, select, textarea) { font-size: max(16px, 1em); }   /* no iOS zoom on focus */
  html[data-display='standalone'] { overscroll-behavior-y: none; }
}
```

Do not add press-scale animations yet; motion tokens come in Phase 2.

### Viewport

In `app/layout.tsx` add `viewportFit: 'cover'` and `interactiveWidget: 'resizes-content'` to `viewport` (check the field names in the Next docs; keep zoom allowed: no `maximumScale`, no `userScalable: false`).

### Tokens (D09)

Add a `layout: adaptive` group to `tokens.css` and `tokens.json` with the breakpoints for reference and the touch sizes, so later phases have names:

```
--console-touch-target: 44px;
--console-control-h: 36px;         touch: 44px   (set under html[data-input='touch'])
--console-row-h: 48px;             touch: 56px
```

Keep `theme-tokens.test.ts` passing.

### Gallery `/dev/adaptive`

- `app/dev/adaptive/page.tsx`: development only (`notFound()` otherwise), no session, no service calls, fixture data only. Wrap its content in Console's design-system root (`data-console-ds`, `bg-frame text-fg`) and in `EnvironmentProvider` with an initial size from `resolveInitialEnvironment()`.
- A section nav (`?section=environment` etc.) so later phases add sections: environment, overlays, actions, top bar, lists, records.
- Environment section: shows the live `data-*` values, `useSizeClass()`, and three boxes that use `compact:`, `touch:` and `lite:` variants.
- Allow the route in `proxy.ts` if it blocks unauthenticated `/dev/*` (check how `/dev/dashboard-preview` is reachable).

### Playwright

In `playwright.config.ts` add two Console projects that only match `console/adaptive/**`:

```ts
{ name: 'console-phone-android', testMatch: 'console/adaptive/**/*.spec.ts', use: { ...devices['Pixel 7'], baseURL: 'http://127.0.0.1:3002' } },
{ name: 'console-phone-ios',     testMatch: 'console/adaptive/**/*.spec.ts', use: { ...devices['iPhone 14'], baseURL: 'http://127.0.0.1:3002' } },
```

`tests/ui/console/adaptive/environment.spec.ts`:
- Phone projects: the server HTML of `/dev/adaptive` (fetch with the device user agent via `request.get`) contains `data-env-size="compact"` on the gallery root; after load `<html data-size="compact" data-input="touch">`.
- Desktop Chromium: `data-size="expanded"`, `data-input="pointer"`.
- No hydration warnings in the console (`page.on('console')`).
- No horizontal overflow at 320 px (`page.setViewportSize({ width: 320, height: 640 })`, `scrollWidth <= clientWidth`).

### Shared test helpers (used by every later phase)

`tests/ui/console/adaptive/support.ts`:

```ts
export async function checkAdaptivePage(page: Page, opts?: { axe?: boolean }) {
  await expectNoHorizontalOverflow(page)          // scrollWidth <= clientWidth
  if (opts?.axe !== false) await expectNoAccessibilityViolations(page)   // tests/ui/support/accessibility.ts (axe, already in the repo)
}
export async function expectReducedMotionRespected(page: Page) { … }   // emulateMedia({ reducedMotion: 'reduce' }); no running CSS animations longer than 1 ms
export async function expectTextZoomHolds(page: Page) { … }           // root font-size 200%; no clipped text in [data-slot] chrome, no overflow
```

Every later phase calls `checkAdaptivePage` on each gallery section and page it adds, on the phone and desktop projects, in light and dark (`emulateMedia({ colorScheme })`). An axe violation fails the phase; do not add rule exclusions without naming the reason in the report.

### Visual baselines

`tests/ui/console/visual/console.visual.spec.ts` captures full-page screenshots with `toHaveScreenshot` (Chromium phone at 390×844 and desktop at 1440×900, dark and light, animations disabled, dates frozen with `page.clock.install`):

- Every gallery section (`/dev/adaptive?section=…`).
- Signed-in pages, only when a saved session is available (D14): `/`, `/users`, `/users/[first user]`, `/orgs`, `/orgs/[first org]`, `/apps`, `/requests`, `/settings`, `/billing/operations`, `/audit-log`. Mask volatile text (`mask: [page.locator('[data-volatile]')]`, add `data-volatile` to relative times and counts as you meet them).

Commit this phase's baselines; they are the "before" set. Each later phase updates only the snapshots its change is meant to move (`--update-snapshots` scoped to the files it touched) and lists them in its report, so every visual change is deliberate and reviewable. The later redesign uses the same set.

### Signed-in pages in tests (D14)

Console sessions are checked against Core on every request, and there is no test sign-in. Add `tests/ui/console/adaptive/signed-in.ts`: a Playwright fixture that uses the storage state file named by `CONSOLE_E2E_STORAGE_STATE` and calls `test.skip()` with a clear reason when the variable is unset. Do not add an authentication bypass of any kind. The cloud session cannot sign in, so it relies on the gallery and unit tests; the orchestrator runs the signed-in specs during review.

### Baseline (`research/baseline.md`)

Measure before any later phase changes things, and write a table:
- Per-route first-load JavaScript from `next build` output for `/users`, `/orgs`, `/apps`, `/users/[username]`, `/settings` (run `pnpm --filter @876/console-app build:next` only if memory allows; otherwise record "not run" and why).
- Lighthouse mobile preset (simulated Slow 4G, 4× CPU) on `/dev/adaptive` and the unauthenticated `/login`, or "not run" with the reason.
- Counts: `rg -c "md:hidden|max-md:hidden|hidden md:" apps/console/src`, `rg -l "useIsMobile"`, `rg -l "<ResourceToolbar"`, `rg -l "<DataTable"`.

## Constraints

- No visual change on desktop; no change to Invoice or `packages/ui` behaviour.
- No new dependencies.
- No version fields anywhere.

## Out of scope

Overlays, actions, shell, lists, records, the Reduce visual effects setting (Phase 9).

## Verification

| Check | Command |
| --- | --- |
| Unit tests | `pnpm --filter @876/console-app exec vitest run src/design-system/adaptive src/design-system/data/view-heading src/design-system/views/filter-panel src/design-system/data/data-table-settings src/design-system/layout src/features/crm/components src/design-system/theme --maxWorkers=1` |
| Type check | `cd apps/console && node --max-old-space-size=3800 ../../node_modules/typescript/bin/tsc --noEmit` |
| Lint | `pnpm --filter @876/console-app exec eslint <changed files>` |
| Playwright | `pnpm exec playwright test tests/ui/console/adaptive --project=console-phone-android --project=console-phone-ios --project=console-chromium --trace off` |
| Visual baselines | `pnpm exec playwright test tests/ui/console/visual --project=console-chromium --trace off` (first run writes the snapshots) |
| No Console `useIsMobile` | `rg -n "useIsMobile" apps/console/src` returns nothing |

Unit tests to write: `sizeClassForWidth` boundaries (767, 768, 1023, 1024); `resolveInitialEnvironment` with cookie, `sec-ch-ua-mobile`, iPhone UA, desktop UA (mock `next/headers`); `useSizeClass` server snapshot equals the provider's initial value (`renderToString`); the five migrated components render their phone branch on the server when the provider says `compact`.

## Deliverables

- The PR into `feat/adaptive-console`.
- `plans/adaptive-console/reports/01-environment-and-gallery.md` (Summary, Changes, Changed files, Verification table, Deviations, Known limitations, Follow-up actions) with screenshots of `/dev/adaptive?section=environment` at 390×844 and 1440×900 under `plans/adaptive-console/reports/screenshots/01-*.png`.
- `plans/adaptive-console/research/baseline.md`.
