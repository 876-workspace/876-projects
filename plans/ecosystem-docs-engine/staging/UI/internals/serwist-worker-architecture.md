---
title: Serwist worker build and runtime architecture
summary: Build-time esbuild worker compilation, redirect-safe navigation handling, HEAD-probe offline recovery, and custom worker extension rules.
layer: internals
kind: architecture
sources:
  - scripts/build-serwist.mjs
  - scripts/build-pwa-assets.mjs
  - scripts/serwist-shell-worker.ts
  - scripts/offline-recovery.ts
  - packages/ui/src/components/service-worker-registration.tsx
  - packages/ui/src/lib/offline-recovery-runtime.ts
  - apps/invoice/src/app/sw.ts
  - apps/876/scripts/build-sw.mjs
  - apps/876/src/app/sw.ts
  - apps/console/package.json
  - apps/invoice/package.json
  - apps/876/package.json
replaces:
  - /root/projects/876/docs/pwa.md
---

# Serwist worker build and runtime architecture

876 web applications compile static service workers at build time with esbuild rather than using a runtime Next.js Serwist route. This avoids dynamic worker compilation at request time and ensures every app ships deterministic precache revisions.

## Build pipeline

`scripts/build-serwist.mjs` runs inside each app workspace (`pnpm build:sw`):

1. Reads the app's `package.json` name (`@876/<app>`) and sets `process.env.SERWIST_CACHE_ID` to `876-<app>`.
2. Calls `buildOfflineRecovery` (`scripts/build-pwa-assets.mjs`) to bundle `scripts/offline-recovery.ts` (which invokes `startOfflineRecovery` from `packages/ui/src/lib/offline-recovery-runtime.ts`) to `public/pwa/offline-recovery.js`.
3. Computes content revisions for the 6 precache entries (`/offline.html`, `/pwa/offline-recovery.js`, `/pwa/icon-192.png`, `/pwa/icon-512.png`, `/pwa/icon-maskable-512.png`, `/pwa/apple-touch-icon.png`) and injects them as `self.__SW_MANIFEST`.
4. Selects `src/app/sw.ts` if present in the app workspace, or falls back to `scripts/serwist-shell-worker.ts`.
5. Compiles the entry point as a minified browser IIFE (`target: es2022`) to `public/sw.js`.

## Shared shell worker runtime rules

`scripts/serwist-shell-worker.ts` configures Serwist with `skipWaiting: true`, `clientsClaim: true`, and four `NetworkOnly` runtime caching rules:

- `/api/delivery/active-scopes/stream` (same-origin `GET`): `NetworkOnly` so live streams never enter offline cache.
- `/_next/static/*` (same-origin `GET`): `NetworkOnly` so deployments never mix fresh RSC server markup with stale client chunks. The browser's native immutable HTTP cache still caches hashed assets.
- Document navigations (`sameOrigin && request.mode === 'navigate'`): `NetworkOnly` with `navigationRequestPlugin`.
- All other same-origin `GET` requests: `NetworkOnly`. Cross-origin requests (R2 logos, Sentry, CDNs) are deliberately left unmatched so the browser fetches them natively and transient failures do not become hard worker errors.

Document navigations fall back to `/offline.html` when the network cannot be reached.

{% rule id="ui-sw-redirect-safe-navigation" name="Redirect-safe service worker navigations" status="specified" %}
Service workers must disable Navigation Preload (`disableNavigationPreload()`) and re-issue `navigate` requests as plain same-origin `GET` requests with `redirect: "manual"` and `credentials: "include"`, so server redirects (such as `/` to `/login`) return an opaque redirect instead of failing with `no-response`.
{% source path="scripts/serwist-shell-worker.ts" symbol="navigationRequestPlugin" line=38 role="enforcer" /%}
{% source path="scripts/serwist-shell-worker.ts" symbol="disableNavigationPreload" line=118 role="enforcer" /%}
{% /rule %}

## Offline recovery loop

The static `/offline.html` fallback loads `/pwa/offline-recovery.js`. Because the browser `online` event only reflects network interface presence (not actual upstream internet reachability), `packages/ui/src/lib/offline-recovery-runtime.ts` actively measures connectivity using same-origin `HEAD` probes on an exponential backoff schedule (`probeUrl: '/pwa/offline-recovery.js'`, `probeTimeoutMs: 5000`, `initialDelayMs: 2000`, `maxDelayMs: 30000`, `backoffFactor: 1.5`), re-armed on `online`, `visibilitychange`, and bfcache `pageshow`. Using `HEAD` intentionally bypasses Serwist's `GET`-only route handlers so probes always test the real network.

## Custom worker consumers

| App | Worker mode | Extra runtime behavior |
| --- | --- | --- |
| `apps/console` | Shared shell worker (`scripts/serwist-shell-worker.ts`) | Standard network-only policy and offline document fallback. |
| `apps/invoice` | Custom worker (`apps/invoice/src/app/sw.ts`) | Adds `CacheFirst` for `/_next/static/` (256 entries, 1 year) and Google Fonts (32 entries), a 24-hour `BackgroundSyncPlugin` queue (`invoice-offline-mutations`) for `POST /api/invoices/draft*` and `POST /api/expenses/draft*`, `SKIP_WAITING` client messages, and Web Push (`push` and `notificationclick`) handlers, while keeping navigations redirect-safe and dynamic same-origin requests `NetworkOnly`. |
| `apps/876` | App-local build script (`apps/876/scripts/build-sw.mjs`) and custom worker (`apps/876/src/app/sw.ts`) | Precaches `/~offline` and `/pwa/offline-recovery.js`, places redirect-safe `NetworkOnly` navigation handling ahead of `@serwist/turbopack/worker` `defaultCache`, and disables Navigation Preload. |

## Used by

{% used-by targets=["guide:UI/pwa-and-service-worker-setup"] %}
- 876 Console (`apps/console/src/app/layout.tsx` and `apps/console/package.json`).
- 876 Invoice (`apps/invoice/src/app/layout.tsx`, `apps/invoice/src/app/sw.ts`, and `apps/invoice/package.json`).
- 876 Web (`apps/876/scripts/build-sw.mjs`, `apps/876/src/app/sw.ts`, and `apps/876/package.json`).
{% /used-by %}

## Implementation and decisions

{% source path="scripts/build-serwist.mjs" role="owner" /%}
{% source path="scripts/build-pwa-assets.mjs" role="owner" /%}
{% source path="scripts/serwist-shell-worker.ts" role="owner" /%}
{% source path="scripts/offline-recovery.ts" role="owner" /%}
{% source path="packages/ui/src/components/service-worker-registration.tsx" symbol="ServiceWorkerRegistration" role="owner" /%}
{% source path="packages/ui/src/lib/offline-recovery-runtime.ts" symbol="startOfflineRecovery" role="owner" /%}
{% source path="apps/invoice/src/app/sw.ts" role="caller" /%}
{% source path="apps/876/scripts/build-sw.mjs" role="caller" /%}
{% source path="apps/876/src/app/sw.ts" role="caller" /%}
