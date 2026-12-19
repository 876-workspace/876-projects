# Console install, update, offline and performance

Phase 9 · Issue CON-156 · Plan `plans/adaptive-console/plan.md` · Decisions D03, D10 · Builds on Phase 8 (runs last of the code phases).

## Objective

Console behaves like an installed app on low-end phones and slow, unreliable networks: it can be installed with a clear prompt, updates without surprise reloads, keeps the user's work when the network drops, lets the user turn off heavy effects, and reports real field performance so the redesign can be measured.

## How to work

- Branch `feat/adaptive-console-9-pwa-performance` from `feat/adaptive-console-8-app-org-workspace` (the previous phase's branch; phases are stacked). PR into `feat/adaptive-console-8-app-org-workspace`, title `feat(console): install prompt, update prompt and field performance`.
- Do the whole phase yourself; do not delegate.
- `packages/ui/src/components/service-worker-registration.tsx` is shared with Invoice. Change it additively: new optional props with today's behaviour as the default for Invoice, Console opting in.

## Current code

| File | Today |
| --- | --- |
| `apps/console/src/app/manifest.ts` | name, short name, standalone, three icons; no `id`, `shortcuts`, `screenshots`, `orientation`; `background_color` white only |
| `packages/ui/src/components/service-worker-registration.tsx` | registers `/sw.js`; reloads the page on `controllerchange` (silent update) and on every `online` event (loses unsaved input after a network blip) |
| `apps/console/src/app/sw.ts`, `scripts/build-serwist.mjs` | Serwist worker; navigations NetworkOnly |
| `apps/console/src/app/layout.tsx` | viewport without `viewportFit: 'cover'` or `interactiveWidget` (Phase 1 adds them; confirm) |
| Appearance settings (`app/(app)/settings/...appearance`, find with `rg -l "Appearance" apps/console/src/app`) | theme choice |
| Performance tier (Phase 1) | `data-perf` from `deviceMemory`, `hardwareConcurrency`, `saveData`, `prefers-reduced-motion`; `876_perf` cookie read on the server |

## Target

### Update prompt instead of silent reload

```tsx
<ServiceWorkerRegistration updateMode="prompt" onlineMode="notify" />   // Console
<ServiceWorkerRegistration />                                           // Invoice: defaults 'reload' and 'reload', unchanged
```

- `updateMode="prompt"`: when a new worker is `installed` and waiting, show a toast "Update available · Reload" (Console toast, above the dock, safe-area aware, stays until acted on). Reload posts `SKIP_WAITING` and reloads once on `controllerchange`. If the page has a dirty form (`[data-dirty="true"]` anywhere, set by Console form wrappers; add it to the shared form hook if one exists), the toast says "Update available · Reload after saving".
- `onlineMode="notify"`: no reload on `online`. Instead an offline banner (below the top bar: "You're offline. Changes will not be saved.") appears on `offline` and disappears on `online`; lists show a "Refresh" action in the banner as it disappears.
- Add `SKIP_WAITING` message handling in `sw.ts` if Serwist's default does not already (`skipWaiting: false` with a message listener).

### Chunk-load failure recovery

After a deploy, an open tab can request chunks that no longer exist. In Console's root error boundary and `global-error.tsx`, detect `ChunkLoadError` / "Loading chunk … failed" / failed dynamic import, and reload once (guard with a `sessionStorage` flag including the build id) instead of showing the error page. Cover with a unit test.

### Install hint

- `adaptive/pwa/install-hint.tsx` (client): on compact, in browser display mode only, after the second visit (count in `localStorage`), show a dismissible card at the end of Home: Android/Chromium uses the captured `beforeinstallprompt`; iOS Safari shows "Tap Share, then Add to Home Screen" with the share icon. Dismissal is remembered 30 days. Never shown in standalone mode.
- Manifest: add `id: '/'`, `orientation: 'portrait'` is **not** set (tablets rotate), `shortcuts` (Users, Organizations, Requests, Search with `?search=1`), `screenshots` (one narrow 1080×2340, one wide 2880×1800; capture from the gallery with Playwright and save in `public/pwa/`), and `background_color`/`theme_color` that match the dark theme when `prefers-color-scheme: dark` via the `theme-color` meta with media queries in `layout.tsx`.

### Reduce visual effects

In Appearance, a switch "Reduce visual effects" (System / On / Off). It writes the `876_perf` cookie (`lite`, `full`, or deleted for System; `Path=/; Max-Age=31536000; SameSite=Lax`) and updates `data-perf` at once without reload. The server reads the cookie in the root layout (Phase 1) so the first paint is right.

### Field performance data

- Report Core Web Vitals (LCP, INP, CLS, TTFB) with Next's `useReportWebVitals` in a small client component mounted in the root layout.
- Send with `navigator.sendBeacon` to a first-party route `POST /api/vitals` (`app/api/vitals/route.ts`), batched per page view.
- Payload: metric name, value, rating, route **pattern** (for example `/users/[username]`, not the actual path), size class, perf tier, effective connection type, build id. No user id, organization, IP, query string or user agent string.
- The route validates with zod, drops bad input, and logs one structured line per batch (`console.info(JSON.stringify({ type: 'web-vitals', ... }))`); storage and dashboards are a follow-up. Rate-limit by dropping when over 20 metrics per request.
- Sample: 100% in lite tier, 25% otherwise (constant in the component).

### Budgets

Add `tests/ui/console/adaptive/budgets.spec.ts` with a Playwright check on the gallery and the Users list at 390×844 with CPU throttling 4× (CDP `Emulation.setCPUThrottlingRate`) and Slow 4G: LCP under 2.5 s, no long task over 200 ms after load, total JS transferred for the Users list under a figure you measure on the branch base plus 10% (record both numbers in the report). Mark the spec `@budget` so it can run separately.

### Inputs on phones

Check every Console text input, select and textarea renders at 16px or larger on compact (iOS zooms below that). Fix at the token level (`--console-input-font-size`), not per page.

## Verification

| Check | Command |
| --- | --- |
| Unit tests | `pnpm --filter @876/console-app exec vitest run src/design-system/adaptive/pwa src/app/api/vitals --maxWorkers=1`; `pnpm --filter @876/ui exec vitest run src/components --maxWorkers=1` |
| Invoice unchanged | `pnpm --filter @876/invoice-app exec vitest run src/app/layout --maxWorkers=1` (or the files that render `ServiceWorkerRegistration`) |
| Type check | Console and `packages/ui` |
| PWA | `NEXT_PUBLIC_PWA_TEST=1` build and Playwright: manifest fields, update toast after swapping `sw.js`, offline banner with `context.setOffline(true)`, no reload on `online` |
| Budgets | `pnpm exec playwright test tests/ui/console/adaptive/budgets.spec.ts --project=console-phone-android --trace off` |

## Deliverables

PR into `feat/adaptive-console`; `plans/adaptive-console/reports/09-pwa-and-performance.md` with the budget numbers, screenshots of the install hint (Android and iOS), the update toast and the offline banner.
