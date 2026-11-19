---
title: Add PWA and service worker support to an 876 web app
summary: Wire the shared build-time Serwist service worker, browser registration, and offline recovery fallback into a Next.js app.
layer: guides
kind: how-to
sources:
  - scripts/build-serwist.mjs
  - scripts/build-pwa-assets.mjs
  - scripts/serwist-shell-worker.ts
  - scripts/offline-recovery.ts
  - packages/ui/src/components/service-worker-registration.tsx
  - packages/ui/src/lib/offline-recovery-runtime.ts
  - apps/console/package.json
  - apps/invoice/package.json
replaces:
  - /root/projects/876/docs/pwa.md
---

# Add PWA and service worker support to an 876 web app

All 876 web apps compile their service worker at build time and serve it as a static asset. Never bundle a service worker dynamically at request time.

## Before you begin

- Confirm your app is a workspace package whose name begins with `@876/` so the build helper can derive a unique cache namespace.
- Decide whether the app needs the **shared shell worker** (network-only navigation and same-origin fetches with an offline fallback page) or a **custom worker**. Only add a custom worker when the product has explicit offline queue or notification requirements, such as 876 Invoice's background-sync draft queue.

{% callout type="caution" title="Never cache authenticated domain state" %}
Do not cache tenant or user API data in Cache Storage just to make an app appear offline-capable. Navigations and application API requests must remain network-authoritative unless backed by a dedicated offline product design.
{% /callout %}

## Steps

{% steps variant="numbered" %}
{% step title="Add the worker build step to your app scripts" scope="server" %}
Run the shared Serwist build helper before both development and production Next.js builds. The build helper compiles the offline recovery script and writes the bundled service worker before Next.js starts.

{% code language="json" title="Workspace scripts" %}
```json
{
  "scripts": {
    "dev": "pnpm build:sw && next dev --turbopack --port 3002",
    "build:sw": "node ../../scripts/build-serwist.mjs",
    "build": "pnpm build:next",
    "build:next": "pnpm build:sw && NEXT_TELEMETRY_DISABLED=1 next build --webpack"
  }
}
```
{% /code %}
{% /step %}

{% step title="Add the manifest, offline fallback page, and icons" scope="client" %}
Create the static assets the build helper precaches and hashes at build time:

- An app web manifest declaring the app name, start URL, and icon entries.
- A static offline fallback document that loads the compiled offline recovery bundle.
- Standard PWA icons (`192px`, `512px`, maskable `512px`, and Apple touch icon).
{% /step %}

{% step title="Configure uncached service worker headers" scope="server" %}
Configure your Next.js response headers so the compiled service worker script is served as JavaScript with `Cache-Control: no-cache, no-store, must-revalidate`, `Content-Security-Policy: default-src 'self'; script-src 'self'`, and `Service-Worker-Allowed: /`. This guarantees browsers check for updated workers after every deployment.
{% /step %}

{% step title="Mount browser registration in the root layout" scope="client" %}
Import `ServiceWorkerRegistration` from `@876/ui/service-worker-registration` and render it in the root layout.

{% code language="tsx" title="Root layout" %}
```tsx
import { ServiceWorkerRegistration } from '@876/ui/service-worker-registration'

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <ServiceWorkerRegistration />
        {children}
      </body>
    </html>
  )
}
```
{% /code %}
{% /step %}
{% /steps %}

## What happens next

- In production, or whenever `NEXT_PUBLIC_PWA_TEST=1` is set, the browser registers the service worker at scope `/` and reloads when a newer service worker takes control (`controllerchange`) or connectivity returns (`online`).
- In normal local development, `ServiceWorkerRegistration` unregisters stale service workers and clears Cache Storage automatically so an older compile cannot hydrate stale chunks.
- When a user loses connectivity during a document navigation, the worker serves the precached offline fallback page. Its embedded recovery script probes connectivity with lightweight same-origin `HEAD` requests on an exponential backoff and reloads the page automatically once the network responds.

## When something goes wrong

| Problem | Cause | Fix |
| --- | --- | --- |
| Build fails with `Serwist builds require an @876 app workspace` | The app package name does not start with `@876/`. | Rename the workspace package to `@876/<app-name>` and rerun `build:sw`. |
| Signed-out redirects fail with `no-response` | A custom worker intercepted navigation requests without preserving manual redirect mode or left Navigation Preload enabled. | Re-issue navigation requests with `redirect: "manual"` and disable Navigation Preload, matching the shared shell worker. |
| Offline fallback never recovers after Wi-Fi returns | The fallback page relies only on the browser `online` event instead of loading the bundled recovery script. | Ensure the offline fallback page loads the compiled offline recovery asset so `HEAD` probes detect restored uplink connectivity. |
| Stale assets appear during local development | A previous production or `NEXT_PUBLIC_PWA_TEST=1` registration remained active. | Unset `NEXT_PUBLIC_PWA_TEST` and reload once; the component automatically unregisters workers and clears Cache Storage in development. |
| Browser console logs Serwist `NetworkOnly` `no-response` | A same-origin request failed at the network layer (transient disconnect or aborted navigation). | Do not assume a server render crash from the worker console log alone; inspect application and API server logs. |

## Test it

1. Run `pnpm --filter <workspace> build:sw` and verify the static worker and recovery bundle build cleanly.
2. Confirm `/manifest.webmanifest` and all four icon URLs return HTTP 200.
3. Verify the service worker endpoint returns `Cache-Control: no-cache, no-store, must-revalidate` and `Service-Worker-Allowed: /`.
4. Start the app with `NEXT_PUBLIC_PWA_TEST=1` (or in production mode) and verify the worker registers at scope `/`.
5. Toggle offline mode in browser DevTools, navigate to a page, confirm the offline fallback page renders, then restore connectivity and verify automatic recovery.
6. Confirm signed-out redirects (such as `/` redirecting to `/login`) succeed while controlled by the worker.

{% under-the-hood title="Under the hood" targetEntity="module:scripts/build-serwist" %}
The build helper writes `/pwa/offline-recovery.js` and `public/sw.js`, checks for an app-local custom worker entry at `src/app/sw.ts`, and falls back to `scripts/serwist-shell-worker.ts` when absent. 876 Console uses the shared shell worker, 876 Invoice ships a custom worker (`apps/invoice/src/app/sw.ts`) for offline draft background sync and push notifications, and the main 876 web app (`apps/876`) compiles its own worker via `apps/876/scripts/build-sw.mjs` and `apps/876/src/app/sw.ts`.

{% source path="scripts/build-serwist.mjs" role="owner" /%}
{% source path="scripts/serwist-shell-worker.ts" role="owner" /%}
{% source path="scripts/build-pwa-assets.mjs" symbol="buildOfflineRecovery" role="owner" /%}
{% source path="packages/ui/src/components/service-worker-registration.tsx" symbol="ServiceWorkerRegistration" role="owner" /%}
{% source path="packages/ui/src/lib/offline-recovery-runtime.ts" symbol="startOfflineRecovery" role="owner" /%}
{% source path="apps/876/scripts/build-sw.mjs" role="caller" /%}
{% /under-the-hood %}
