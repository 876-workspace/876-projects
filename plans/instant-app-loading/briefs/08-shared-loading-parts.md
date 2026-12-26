# Shared loading and offline parts

Issue: UI-9 · Report: `plans/instant-app-loading/reports/08-shared-loading-parts.md`

## Objective

Console and Invoice can take the first paint, navigation feedback, route skeletons, offline shell and Worker timing from shared packages, giving only their own routes, skeletons and colours.

## Scope

Repository `876-workspace/876`.

- `packages/ui/src/components/`: `first-paint-style.tsx`, `theme-script.tsx`, `nav-progress.tsx`, `service-worker-registration.tsx`
- `packages/ui/src/navigation/` (new), `packages/ui/src/app-shell/` (new)
- `packages/ui/package.json` exports, `scripts/shared-ui-packages.mjs` if exports need it
- `scripts/build-app-shell.mjs` (new), `scripts/workers/worker-timing.ts` (new)
- Tests beside each

## Check first

- Read the merged or open code of Phases 1, 2, 4 and 5 in `876-projects`. That code, with its review fixes, is the source. The Briefs are not.
- `packages/ui` parts here are used by other apps too (`apps/876`, `apps/enterprise`, `apps/auth`). Find every use before changing one.
- `scripts/build-serwist.mjs` and `scripts/serwist-shell-worker.ts` still build the workers for Console and other apps.

## Requirements

### 1. Parts

| Export | From Projects | Given by the app |
| --- | --- | --- |
| `@876/ui/first-paint-style` | `FirstPaintStyle` | light and dark page background |
| `@876/ui/theme-script` | saved page background, `theme-color` update | nothing; behaviour is the same when nothing is saved |
| `@876/ui/navigation` | store, `NavigationArrival`, `NavigationRegion`, `useNavigationTarget`, `createRouteSkeletons(list)`, `MainNavigationLink` | the route list |
| `@876/ui/app-shell` | shell document, shell script, flag component, `shell=off` removal, sign-out clearing | name, frame skeleton, route list, offline text |
| `@876/ui/nav-progress` | reads the navigation store | nothing |
| `@876/ui/connection-recovery` | `useConnectionRecovery`, `isConnectionError`, the reconnecting and connection-lost pages, `sendClientError` | the report address and app name |

- The navigation store must be one instance per page. `instrumentation-client.ts` and the components must import the same module; prove it in a built bundle, because a duplicate would silently do nothing.
- Apps that have not adopted the store must keep a working progress bar. If `nav-progress` hears nothing from the store it has no other start, so add the store to every app that mounts `NavProgress` in this phase. It is one line in `instrumentation-client.ts` and one component.
- Colours and sizes come from existing tokens. Add none.

### 2. Shell builder

`node ../../scripts/build-app-shell.mjs`, run from an app folder, reads `src/app-shell/config.tsx`:

```ts
export default defineAppShell({
  name: 'Invoice',
  colors: { light: '#…', dark: '#…' },
  Frame: InvoiceFrameSkeleton,
  routes: invoiceRouteSkeletons,
  paths: ['', 'customers', 'invoices'],
  offline: { title: "You're offline", detail: 'Reconnect to open 876 Invoice.' },
})
```

It writes `public/sw.js`, with the size, content and same-bytes rules from Projects. `paths` is checked against the folders under `src/app/(app)`: a missing or extra entry fails the build. Public form paths and sign-in paths are always refused.

It replaces `build-serwist.mjs` only for apps that have a config. Other apps keep the present worker. When the last app has moved, the Serwist scripts can go; list that as a follow-up if any remain.

### 3. Requests the worker should not touch

Whatever worker remains for other apps must stop answering requests only to fetch them. In `serwist-shell-worker.ts`, delete the catch-all same-origin rule and the static-file rule. Keep navigation and the offline page. Check that streams and downloads are unaffected.

`/offline.html` answers 307 to `/offline` on Workers, because static assets drop `.html`. Confirm the stored offline page still works after that redirect, and store the final address if it does not.

### 4. Worker timing

Console and Invoice use OpenNext's generated `worker.js` directly. Provide `withWorkerTiming(handler)` from Phase 1's code, so each can add a small `worker.ts` later. Keep the default export's other handlers and the generated named exports.

## Constraints

- Shared parts hold no product names, routes or permissions.
- Do not change Console's or Invoice's screens here; only the one-line store wiring.
- Follow the package's `AGENTS.md` for exports, and run `scripts/check-shared-ui-transpile.mjs` and `scripts/check-rsc-boundaries.mjs`.

## Tests

- The Projects tests for each part, moved with it.
- Two builds of one config give the same bytes; a config with an unknown path fails.
- `nav-progress` starts and ends from the store in an app with no route list.
- The remaining Serwist worker leaves an API request, a stream and a static file alone.

## Verification

- `pnpm --filter @876/ui test` for the changed files, and its typecheck
- The structure, transpile and boundary checks named above
- Typecheck of every app whose `instrumentation-client.ts` changed

## Acceptance criteria

- [ ] An app adopts the parts with a config, a route list and three components in its layout.
- [ ] One store instance is shared, proved in a bundle.
- [ ] No worker answers a request only to fetch it again.
