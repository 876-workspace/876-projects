# PWA and performance report

Issue: PROJ-984 · Plan: Adaptive layer in 876 Projects, Phase 7 · Worker: Duet

## Summary

Projects uses Console's install hint, update prompt, offline banner, chunk-reload recovery and Web Vitals reporting. Projects keeps its own service worker (`public/sw.js`) and its registration component, which now asks before an update reloads the page instead of reloading on its own. Field vitals go to a new `/api/vitals` route that logs one line per batch on the server, because Projects has no telemetry store that fits.

## Changes

- **PWA module** (`adaptive/pwa/`): copied from Console with the D05 import rewrites. `update-prompt.tsx` imports `subscribeToWorkerUpdate` from Projects' own `components/ui/components/service-worker-registration.tsx`. The install card reads "Add Projects to your Home Screen".
- **Service worker registration**: Projects' copy of the shared `service-worker-registration.tsx` is brought up to the current shared version, which adds `updateMode` (`prompt` announces a waiting worker instead of reloading) and `onlineMode` (`notify` leaves the reconnect to the offline banner instead of reloading the page). The worker file, its `/sw.js` scope and the development cache cleanup are unchanged. The root layout mounts it as `<ServiceWorkerRegistration updateMode="prompt" onlineMode="notify" />`, with `UpdatePrompt`, `InstallPromptCapture` and `WebVitalsReporter` beside it, as Console's root layout does.
- **Update prompt**: the "Update available" toast stays until Reload and asks the user to save first when a form on the page has unsaved edits. `AnnouncementRegion` no longer shows its own update or offline bar (`watchUpdates={false}`, `watchConnectivity={false}` from `WorkspaceAnnouncementRegion`). `use-app-update.ts` stays, because the shared `AnnouncementRegion` still calls it (with the bar turned off).
- **Offline banner**: mounted in the shell under the phone shell, above the page, as in Console.
- **Install hint**: on Home (`app/(app)/page.tsx`), shown to phones in a browser tab from the second visit; dismissal holds for 30 days. The install guide page (`/install`) stays.
- **Chunk-reload recovery**: `app/(app)/error.tsx` reloads once when a page asks for a chunk that a newer deploy removed. Projects has no root `error.tsx` or `global-error.tsx`, so the signed-in segment's boundary is the one place it applies.
- **Web Vitals**: `WebVitalsReporter` beacons one batch per page view (route pattern, size class, performance tier, connection type, build id and the metrics; no user, organization, path values or user agent) to `/api/vitals`. The route (copied from Console) accepts only signed-in sessions, caps the body at 8 KB, validates the batch, and logs it as one structured `web-vitals` line. It stores nothing.
- **Gallery and spec**: `app/dev/adaptive/_sections/pwa-section.tsx` (both install cards, both banner states, the update toast with and without unsaved edits) and `tests/ui/projects/adaptive/pwa.spec.ts`.

Where vitals go (Brief scope item 4): Projects has no telemetry or statistics layer that records client events (`/api/metrics/summary` only reads integration metrics), so the route logs on the server. I could not file the storage Issue in 876 Projects from this environment, because no 876 Projects tools are connected here; it is listed under follow-ups.

## Changed files

- Added: `src/design-system/adaptive/pwa/` (13 files), `src/app/api/vitals/route.ts` and its test, `src/app/dev/adaptive/_sections/pwa-section.tsx`, `tests/ui/projects/adaptive/pwa.spec.ts`.
- Changed: `src/app/layout.tsx`, `src/app/(app)/page.tsx`, `src/app/(app)/error.tsx`, `src/components/shell/shell.tsx`, `src/components/shell/workspace-announcement-region.tsx`, `src/components/ui/components/service-worker-registration.tsx` and its test, `src/app/dev/adaptive/page.tsx`, `src/app/dev/adaptive/sections.ts`, `src/design-system/adaptive/SOURCE.md`.

## Verification

| Check | Command | Result |
| --- | --- | --- |
| New and changed tests | `pnpm exec vitest run --config vitest.config.ts src/design-system/adaptive/pwa src/app/api/vitals src/components/ui/components/service-worker-registration.test.tsx src/components/ui/announcements src/components/shell "src/app/(app)/page.test.tsx" "src/app/(app)/install"` | 21 files, 120 tests pass |
| Whole unit suite | `pnpm exec vitest run --config vitest.config.ts` | 956 of 975 files, 6,469 of 6,492 tests pass; the same 19 files fail as in Phase 6, all of which fail at the base commit |
| Types | `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit -p tsconfig.json` | 1 error, the existing `cloudflare:workers` one |
| Lint | `pnpm exec eslint <changed source files>` | 0 errors, 0 warnings |
| Browser specs | `pnpm exec playwright test tests/ui/projects/adaptive/pwa.spec.ts` | Not run: no browser here |
| Screenshots | | Not taken, for the same reason |

## Deviations

- The Brief says to remove `use-app-update.ts` if nothing else needs it; the shared `AnnouncementRegion` still imports it, so it stays.
- Console's pwa spec also checks its manifest (id, shortcuts, no fixed orientation). Projects' manifest is outside this plan's scope, so that test is left out.
- `onlineMode="notify"` means coming back online no longer reloads the page; the offline banner says "Back online" instead and keeps typed input. This follows Console (D11 there) and the Brief's "replacing its own versions".
- `src/app/(app)/page.tsx` already failed Prettier's check before this phase; I left its existing formatting alone.

## Known limitations

- Browser specs and screenshots not run, including the Chromium test that a new worker waits for Reload.
- Vitals are logged, not stored.

## Follow-up actions

- File an Issue in 876 Projects for storing field vitals (a table or the statistics layer, and a dashboard), then point `/api/vitals` at it.
- Run `pnpm exec playwright test tests/ui/projects/adaptive/pwa.spec.ts` with `NEXT_PUBLIC_PWA_TEST=1` on a machine with browsers.
- PROJ-984 can close when this phase merges.
