# Offline app shell in Projects

Issue: PROJ-1195 · Report: `plans/instant-app-loading/reports/05-offline-shell-in-projects.md`

## Objective

Opening Projects on a device that has visited before shows the themed frame and the right skeleton at once, online or offline. The real page then loads from the network exactly as it does today. Follow D01, D02, D03, D09 and D13.

## Scope

Repository `876-workspace/876-projects`.

- `src/app-shell/` (new): shell document, styles entry, browser script, worker source
- `scripts/app-shell/build.mjs` (new) and its tests
- `public/sw.js` (now generated and ignored by Git), `public/pwa/connection.txt` (new), `public/_headers`
- `package.json` build scripts, `.gitignore`
- `src/components/ui/components/service-worker-registration.tsx` and its test
- `src/components/shell/app-shell-flag.tsx` (new), the sign-out handlers, the sign-in page
- `src/lib/performance/browser-timing.ts`

## Check first

- `public/sw.js` is still a worker with no fetch handler that deletes every cache. Read its comment: it records why Projects stopped answering pages from a worker. This design answers both reasons, so keep its two rules: never store a page or page data, and never answer with a network response.
- `ServiceWorkerRegistration` runs with `updateMode="prompt"`.
- `next.config.ts` sends no `script-src` policy for pages. If one now exists, the shell's inline script needs its hash in it.

## Requirements

### 1. Shell document

One self-contained HTML file with no requests of its own: no scripts, fonts, styles or images from the network. It has:

- the same `lang`, viewport and theme-colour tags as the root layout
- `FirstPaintStyle`, `ThemeScript` and `EnvironmentScript` from Phase 2, unchanged
- one `<style>` with only the rules it uses
- `FrameSkeleton`, and one `<template data-route="<id>">` per main destination, from the Phase 4 list
- the app's logo, and the phone dock with its real icons and labels as inline drawings. Its items are ordinary links to `/`, `/my-work`, `/projects` and `/issues`, the active one chosen by path. More and Search are shown but disabled until the app loads
- a hidden offline message: "You're offline", "Reconnect to open 876 Projects.", and a "Try again" button
- the shell script from section 2

`scripts/app-shell/build.mjs` renders it with `react-dom/server` (`renderToStaticMarkup`) from the real skeleton components, bundled with the esbuild already in the repository. For styles, compile `globals.css` with the Tailwind compiler already installed, giving it only the class names found in the rendered HTML. Use a system font stack.

The build fails when the result is over 60 KB compressed, contains `http:`, `https:` or `url(` other than an SVG namespace, or contains `/_next/`. The same source must give the same bytes: no times, build ids or random names.

### 2. Shell script

Plain JavaScript, inlined, no dependencies:

```js
var HANDOVER = 'app-shell:handover'
var here = location.href.split('#')[0]

function start() {
  if (read(localStorage, '876:app-shell') === '1') showSkeletonFor(location.pathname)
  mark('app-shell:start', performance.timeOrigin)
  var last = parse(read(sessionStorage, HANDOVER))
  if (last && last.url === here && Date.now() - last.at < 10000) return loadDirectly()
  if (navigator.onLine === false) return showOffline()
  fetch('/pwa/connection.txt', { cache: 'no-store' }).then(
    function (response) { return response.ok ? handOver() : showOffline() },
    showOffline
  )
}

function handOver() {
  write(sessionStorage, HANDOVER, JSON.stringify({ url: here, at: Date.now() }))
  var worker = navigator.serviceWorker && navigator.serviceWorker.controller
  if (!worker) return loadDirectly()
  var channel = new MessageChannel()
  var timer = setTimeout(loadDirectly, 500)
  channel.port1.onmessage = function () { clearTimeout(timer); location.reload() }
  worker.postMessage({ type: 'APP_SHELL_HANDOVER', url: here }, [channel.port2])
}

function loadDirectly() {
  var url = new URL(location.href)
  url.searchParams.set('shell', 'off')
  location.replace(url.href)
}
```

- `location.reload()` is used, not `replace` with the same address, because an address with a `#` would only scroll.
- Give the connection check a 4 s limit. After that, hand over anyway: a slow connection is not an offline one, and the skeleton stays.
- Every storage call is inside `try`; private browsing can refuse it.
- `showOffline` replaces the skeleton with the message, and starts again on the `online` event or "Try again". It clears the handover record first.
- The skeleton is chosen with the same pattern rules as Phase 4. Generate the small matcher from the route list; do not write a second list by hand.

### 3. Service worker

Source in `src/app-shell/service-worker.ts`, built to `public/sw.js` with the shell HTML inside it as a string:

```ts
const handovers = new Map<string, number>()

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') void self.skipWaiting()
  if (event.data?.type === 'APP_SHELL_HANDOVER') {
    handovers.set(event.data.url, Date.now() + 10_000)
    event.ports[0]?.postMessage('ready')
  }
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET' || request.mode !== 'navigate' || request.destination !== 'document') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin || url.searchParams.get('shell') === 'off') return
  if (!isShellPath(url.pathname)) return
  const key = url.href.split('#')[0]
  const until = handovers.get(key)
  handovers.delete(key)
  if (until !== undefined && until > Date.now()) return   // the browser loads the real page
  event.respondWith(new Response(SHELL_HTML, { headers: SHELL_HEADERS }))
})
```

- Every other request returns without `respondWith`, so the browser handles it as if there were no worker.
- `isShellPath` allows the first path parts of the signed-in routes. Generate the list from the folders under `src/app/(app)`, and `/` itself. It never includes `api`, `login`, `register`, `callback`, `auth`, `portal`, `onboarding`, `unavailable`, `no-access`, `monitoring` or any path with a file ending.
- `SHELL_HEADERS`: `text/html; charset=utf-8`, `cache-control: no-store`, and the page security headers from `next.config.ts`. Share the list rather than copying it.
- `install` does not call `skipWaiting`. `activate` deletes caches left by earlier workers and claims pages.
- Where `event.addRoutes` exists, send `/_next/static/`, `/api/` and `/monitoring` straight to the network at install, inside `try`.

`APP_SHELL=off` builds a worker with no fetch handler that calls `skipWaiting()` on install, deletes caches and claims pages.

- Offline, a dock link opens that section's skeleton with the offline message, from the device. The message sits over the skeleton, so the section can still be recognised.
- `useConnectionRecovery` probes `/sw.js`. Change it to `/pwa/connection.txt`, so both use one file.

### 4. Build order

`public/sw.js` is generated before `next build`, in both `dev:web` and `build:next`, so the Cloudflare build and the self-hosted build both include it. Add it to `.gitignore`. Check `Dockerfile`, `scripts/verify-self-hosted.mjs` and the release scripts for a copy of the old file.

`public/_headers`: `/pwa/connection.txt` gets `Cache-Control: no-store`. `/sw.js` keeps its rules. The file holds `ok`.

### 5. The app's side

- `AppShellFlag`, a client component in the signed-in frame, sets `876:app-shell` to `1`. The sign-out handlers in the sidebar and account sheet, and the sign-in page on load, remove it together with `876:page-background` and the handover record. Find every sign-out path, including an ended session and an organization switch. A switch keeps the flag.
- On start, the app removes `shell=off` from the address with `history.replaceState`, keeping Next.js's history state, and clears the handover record.
- Record `shell-visible`: from the shell's start to its first paint, read from `app-shell:start`. Add the shell's own time to `frame-visible` so a launch through the shell is not reported as faster than it was.
- An update shows the existing "Update available" message. After the person agrees, the page reloads once.

## Constraints

- Nothing about a person, organization or record in the shell, the worker or local storage.
- No page, page data or API response is ever stored.
- Do not use Serwist here; the worker is about 60 lines and stores nothing.
- Development keeps removing workers, as `ServiceWorkerRegistration` does today.

## Tests

- Build: same bytes twice; fails over the size limit, with an external address, or with `/_next/`.
- Shell HTML: holds every main destination's template and none of these words from fixtures: a name, an email, an organization.
- Script, in jsdom: flag present and absent; offline at start; check fails; check is slow; worker does not answer; second visit within 10 s goes direct; an address with a `#` reloads.
- Worker, with a fake `self`: a table of requests with the expected answer (shell or untouched) covering every excluded path, POST, another origin, `shell=off`, an iframe, and a handover used once and then expired.
- `APP_SHELL=off`: answers nothing and takes over at once.
- Offline, each dock link gives its own section's skeleton, and none asks the network for an icon.
- Flag: set in the frame, removed at sign-out and sign-in, kept on an organization switch.
- Registration: no reload on first install; one reload after the person agrees.

## Verification

- `pnpm exec vitest run --config vitest.config.ts src/app-shell scripts/app-shell src/components/ui/components/service-worker-registration src/components/shell src/lib/performance`
- `node scripts/app-shell/build.mjs` twice, comparing `sha256sum public/sw.js`
- `NODE_OPTIONS=--max-old-space-size=4096 pnpm exec tsc --noEmit -p tsconfig.json`

## Acceptance criteria

- [ ] An eligible launch is answered from the device with the frame and the right skeleton.
- [ ] The real page is always loaded by the browser, never through the worker.
- [ ] Sign-in, callbacks, deep links, Back and redirects are untouched, proved by the request table.
- [ ] Offline shows a message with Try again, and recovers by itself.
- [ ] One build setting removes the behaviour from devices.
