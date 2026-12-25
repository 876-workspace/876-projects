# Instant loading and offline app shell

Project: PROJ
Issue: PROJ-1191
Goal: Instant loading and navigation in 876 Projects

## Summary

876 Projects, Console and Invoice open on a blank white page and appear frozen after a tap. This plan makes the interface come from the device and the first bytes, keeps business data on the server, and cuts the server time behind it. The server work that helps every app ships first, then Projects. Console and Invoice then take the proven parts from the shared packages.

Nothing here stores business data on a device, and nothing adds a branded loading screen.

## Verified current state

Read from `main` on 2026-12-23 and measured against the live apps the same day, then checked again on 2026-12-24 (876-projects `f0f9f2961`, 876 `5e93e470d`). Figures are in `research/01-live-measurements.md` and `research/03-access-checks-and-database-connections.md`.

| Symptom | Cause | Evidence |
| --- | --- | --- |
| Long wait before anything | Most lightly spaced requests start the Worker from nothing | `/login` answers in about 0.2 s when loaded and 2 to 4 s when cold, in all three apps. 18 of 25 Projects sign-in requests were cold: 470 to 1,870 ms of CPU against 22 to 61 ms |
| Parallel reads are slow too | Each request in a burst can start its own Worker instance | Billing's own log: 60 of 100 sampled requests were an instance's first, and four within two seconds each started a new one |
| White page in dark mode | The signed-in layout awaits every read with no boundary above it, so the head, the theme script and the frame are not sent | `876-projects/src/app/(app)/layout.tsx`, `876/apps/console/src/app/(app)/layout.tsx`, `876/apps/invoice/src/app/(app)/layout.tsx` |
| Theme script "not working" | It is correct, but it cannot run before the document arrives | `theme-script.tsx` in both repositories |
| Frozen after a tap | The router has no loading boundary to show, and pages await access checks above their own Suspense | Projects: 2 `loading.tsx` for about 205 signed-in pages. Invoice: 6 for about 224. Console: 92 for 318 |
| Skeleton flashes by | The page frame and its data arrive together after the wait, so the fallback shows for a moment | `issues/(list)/page.tsx` awaits access and six reads before returning |
| Slow pages and background requests in Projects | About nine access steps in sequence, each from the web app in us-east-1 to the Projects API in eu-central-1. A step does 9 ms of work and takes 281 ms (175 samples) | `context.ts`, `access-context.ts`, `api-permission.ts`; request logs |
| One access step takes 1.7 s | Core reads permissions in about ten steps, one after another | `retrieveMyAppRuntimeMembership` in `app-access.service.ts`; 49 samples |
| Every Core read is slow | Core, six other services and Console open a new database connection for every query. Hyperdrive was planned on 2026-12-18, failed on a token permission, and was never connected | `maxUses: 1` in eight clients; one Hyperdrive configuration in the account |
| One read made twice | The subscription is read in `context.ts` and again by `resolvePlatformAppId`, which has its own cache | `src/lib/clients/platform-app.ts` |
| Nothing on the device | Projects' service worker has no fetch handler and clears all caches. Console and Invoice store only an offline page, icons and, in Invoice, static files | `public/sw.js`, `scripts/serwist-shell-worker.ts`, `apps/invoice/src/app/sw.ts` |
| Extra delay on every request | Console's and Invoice's workers answer every same-origin GET by fetching it themselves | the last `runtimeCaching` rule in both workers |

Pull request 582 (2026-12-24) already makes a page reload by itself when its connection drops. Phases 4, 5 and 8 build on it.

What is already right and stays: hashed static files are served with `immutable` from Cloudflare's cache; `ThemeScript`; `NavProgress`; Console's `loading.tsx` coverage; the `data-loading` and `navigation-performance` rules.

INV-440 is closed as having added an app-level loading fallback to Invoice. No such file is on `main` today; Phase 11 adds it.

## Architecture

```
tap or launch
  │
  ├─ launch ──> service worker answers with the stored shell (theme, frame, skeleton)
  │                 └─ connected? ──yes──> the browser loads the real page; the shell stays painted
  │                        └────────no───> offline message and Try again
  │
  ├─ first visit ──> Worker sends head + theme + frame skeleton in the first bytes
  │                      └─ access confirmed ──> frame ──> each section streams on its own
  │
  └─ tap in the app ──> navigation store ──> item active at once, skeleton after 80 ms if not ready
                              └─ route arrives ──> skeleton removed
```

| Layer | Holds | Never holds |
| --- | --- | --- |
| Stored shell | Theme, frame outline, one skeleton per destination, page titles | Names, counts, permissions, organization, branding, any record |
| First bytes | The same frame skeleton, sent before access is known | Page content |
| Signed-in stream | Frame, then each section behind its own boundary | Content before its access check |

## Decisions

- [What the device stores](decisions/D01-what-the-device-stores.md)
- [How the stored shell hands over to the page](decisions/D02-shell-handover.md)
- [When the stored shell appears](decisions/D03-when-the-shell-appears.md)
- [Where navigation feedback comes from](decisions/D04-navigation-feedback.md)
- [Which links load ahead of a tap](decisions/D05-link-prefetching.md)
- [Streaming the frame before access is known](decisions/D06-streamed-frame-and-access.md)
- [Cache Components in this delivery](decisions/D07-cache-components.md)
- [What may be shared between requests](decisions/D08-shared-reads.md)
- [Service worker updates](decisions/D09-service-worker-updates.md)
- [Time and size targets](decisions/D10-time-and-size-targets.md)
- [Interface assets available offline](decisions/D13-interface-assets-offline.md)
- [Release order](decisions/D14-release-order.md)
- [OPEN: Where web pages render](decisions/D11-where-web-pages-render.md)
- [OPEN: Where Projects data lives](decisions/D12-where-projects-data-lives.md)

## Phases

| Phase | Name | Issue | Repository | Brief |
| --- | --- | --- | --- | --- |
| 1 | Page load and navigation measurements in Projects | PROJ-1191 | 876-projects | briefs/01-measurements-in-projects.md |
| 2 | Themed first paint and streamed frame in Projects | PROJ-1192 | 876-projects | briefs/02-streamed-frame-in-projects.md |
| 3 | Combined start-up reads in Projects | PROJ-1193 | 876-projects | briefs/03-start-up-reads-in-projects.md |
| 4 | Route skeletons and navigation feedback in Projects | PROJ-1194 | 876-projects | briefs/04-navigation-feedback-in-projects.md |
| 5 | Offline app shell in Projects | PROJ-1195 | 876-projects | briefs/05-offline-shell-in-projects.md |
| 6 | Independent Home sections in Projects | PROJ-1196 | 876-projects | briefs/06-home-sections-in-projects.md |
| 7 | Worker start time and size in Projects | PROJ-1197 | 876-projects | briefs/07-worker-start-in-projects.md |
| 8 | Shared loading and offline parts | UI-9 | 876 | briefs/08-shared-loading-parts.md |
| 9 | Streamed frame and navigation feedback in Console | CON-233 | 876 | briefs/09-console-frame-and-navigation.md |
| 10 | Offline app shell in Console | CON-234 | 876 | briefs/10-console-offline-shell.md |
| 11 | Streamed frame and navigation feedback in Invoice | INV-675 | 876 | briefs/11-invoice-frame-and-navigation.md |
| 12 | Offline app shell in Invoice | INV-676 | 876 | briefs/12-invoice-offline-shell.md |
| 13 | Independent Home sections in Invoice | INV-677 | 876 | briefs/13-invoice-home-sections.md |
| 14 | Worker start time and size in Console | CON-235 | 876 | briefs/14-console-worker-start.md |
| 15 | Worker start time in Invoice, Billing and CRM | INV-678 | 876 | briefs/15-invoice-billing-crm-worker-start.md |
| 16 | Browser journeys in Projects | PROJ-1198 | 876-projects | briefs/16-browser-journeys-in-projects.md |
| 17 | Browser journeys in Console and Invoice | INV-679 | 876 | briefs/17-browser-journeys-in-console-and-invoice.md |
| 18 | Loading, navigation and offline app guide | PROJ-1199 | both | briefs/18-loading-and-offline-guide.md |
| 19 | Database connections in 876 services | CORE-193 | 876 | briefs/19-database-connections-in-876-services.md |
| 20 | App permission check in Core | CORE-194 | 876 | briefs/20-app-permission-check-in-core.md |

Phases 19 and 20 were added on 2026-12-24 and run early; imported Briefs keep their numbers. Order: 1, 19, 20, 3, 2, 4, 5, 6, 7, then 8 to 18. Phase 3 needs 20. Phase 2 needs 3. Phases 1 and 19 can run together. Phase 8 needs 2, 4 and 5. Phases 9 to 15 need 8. Phase 16 needs 1 to 7, Phase 17 needs 9 to 13, and Phase 18 is last.

Two studies sit beside the phases and belong to the orchestrator: PROJ-1200 (Workers or a Node server) and PROJ-1201 (where Projects data lives). They settle the two open Decisions. No phase waits for them.

## Impact

| Area | Status | Detail |
| --- | --- | --- |
| Access control | affected | Phases 2, 9, 11: the frame streams before access is known. Page guards stay and are tested |
| Data on the device | affected | Phases 5, 10, 12: only the static shell. Tests list every stored file |
| Projects API and SDK | affected | Phase 3 adds two read routes and two SDK methods |
| Core | affected | Phase 19 changes how it reaches the database; Phase 20 adds one read route. Access rules do not change |
| Billing, CRM, Work, Time, Personalization, Communications | affected | Phase 19: the connection only. No query or transaction changes |
| Database | n/a | No schema change |
| Shared UI | affected | Phase 8 |
| Money and Billing contracts | reuse | Phase 15 changes loading only; no contract, calculation or transaction changes |
| Analytics and errors | reuse | The existing vitals routes, Sentry and PostHog |
| Community (self-hosted) Projects | affected | Everything must also work with local identity and no Cloudflare |
| Application resilience plan (CORE-161) | reuse | Merged. Phases 9 to 12 keep the shells and failure states it added |
| INV-453 | related | Phase 17 covers its journeys; close it with INV-679 |

## Risks

| Risk | Handling |
| --- | --- |
| `main` moves by about 1,500 commits a week across the two repositories | Each phase starts by merging `main` and running its Brief's checks. Briefs name functions, not only lines |
| Safari has refused pages answered by our worker before | The worker never answers with a network response, only with the stored page. Real pages are loaded by the browser itself (D02). Checked on a real iPhone before release |
| A page renders before its access check | React renders pages beside their layout, so a layout was never the boundary. Every page keeps its guard, and tests assert it (D06) |
| A bad shell reaches devices | One build setting replaces the worker with one that does nothing and takes over at once (D03) |
| Hyperdrive runs out of connections | Each limit stays well below its role's pool. Core goes first and is watched for an hour. Removing the binding goes back |
| A combined access answer lets someone in wrongly | It calls the same services in the same order. Every refusal case is compared before and after (Phase 20) |
| Skeletons hide a slow server | Phases 3, 7, 14 and 15 reduce server time, and data-ready time is measured apart from shell time |
| More Worker CPU from prefetching | Links load ahead only on touch or hover (D05) |

## Verification

- Each phase runs the test files its Brief names and the typecheck of what it changed.
- The full typecheck and build run once per repository before its pull request to `main`.
- `verification/01-phone-checks.md` is done on a real iPhone and a low-cost Android phone before release.
- The Phase 1 script runs against the live apps before and after the release, and the results go in `research/01-live-measurements.md`.
