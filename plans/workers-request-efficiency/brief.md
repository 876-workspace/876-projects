# Shared caching for session and platform lookups on Workers

Issue: PROJ-953. Repositories: `/root/projects/876-projects` (Projects web, API, SDK, CLI daemon) and `/root/projects/876` (Core `apps/api`, Billing `apps/billing-api`, private provider `packages/projects-provider-876`). Edit only; do not commit, push or deploy. Report the full list of changed files and the tests you ran.

## Objective

Cut the number of requests and the CPU each Projects page load costs on Cloudflare Workers. Every Worker has a 128 MB isolate and Workers starts new isolates freely, so module-scope `Map` caches are almost always empty.

## Measurements (one hour of light use, 2026-12-18)

| Service | Path | Calls |
|---|---|---|
| Projects API | `/identity/session` | 139 |
| Projects API | `/v1/host/platform/subscriptions/retrieve` | 91 |
| Projects API | `/v1/host/platform/users/retrieve` | 69 |
| Projects API | `/v1/host/platform/memberships/list-routing` | 69 |
| Projects API | `/v1/host/workspace/members/list` | 56 |
| Projects API | `/service-tokens` | 34 |
| Core | `/organizations/*/apps/by-slug/876-projects` | 117 |
| Core | `/users/*` | 72 |
| Core | `/auth/routing/memberships` | 68 |
| Core | `/oauth/.well-known/jwks.json` | 50 |
| Core | `/oauth/introspect` | 25 |

Billing API: median 2.4 s CPU per request (`/health` alone takes 2–3 s), which points to a full app load on every request.
eight76 daemon: about 930 requests/hour to the Projects API while idle (`delivery/daemon/commands`, `runtime-capabilities`, heartbeat, collection-lease, accounts).

## Requirements

1. **Cross-isolate cache.** Add one small shared helper per repository that caches JSON results in the Workers Cache API (`caches.default`, keyed by a synthetic `https://cache.internal/...` URL, `Cache-Control: max-age=N`), falling back to the current in-memory cache outside Workers (`globalThis.navigator?.userAgent === 'Cloudflare-Workers'`). Never cache across users: keys include the user/org and a SHA-256 of any bearer token. Cache only successful answers; denials keep their existing short TTLs.
2. Use it for:
   - `packages/projects-provider-876/src/providers/identity/session-access.ts`: access answers and `projectsAppIds` (app ID per org: 10 min).
   - `.../identity/session-verifier.ts`: introspection results until token expiry (cap 60 s); JWKS via `createRemoteJWKSet` keeps working but the key set JSON comes from the shared cache (1 h).
   - `.../core/service-auth/verifier.ts`: same JWKS treatment.
   - The host platform handlers behind `/v1/host/platform/{subscriptions,users,memberships}` and `/v1/host/workspace/members/list` in `876-projects/apps/api/src/modules/host-services/` (60 s per org/user).
   - Projects web session lookup `876-projects/src/lib/auth/browser-session.ts`: keep `cache()` and add a 30 s shared cache keyed by token hash.
   - Service tokens (`/service-tokens`): reuse a minted token until 60 s before expiry across isolates.
3. **No shared in-flight promises on Workers.** `core/service-auth/authenticate.ts` `pending` and `providers/work/876.ts` `projectsCalendarIds` share promises across requests; on Workers a request awaiting another request's promise hangs. Skip the in-flight map on Workers.
4. **Daemon polling.** In `876-projects/cli/src/daemon/`, poll commands with exponential backoff while idle (start 5 s, cap 60 s, reset on any command or local activity), and send heartbeat/runtime-capabilities/accounts at most once per minute unless something changed. Keep the delegate admission checks (`DAEMON_NOT_POLLING`) correct with the longer interval.
5. **Billing load per request.** Find why `876-billing-api` reloads on every request (check isolate memory against 128 MB with a module-scope counter logged per request, as done for the Projects API; look for large eager imports and Zod schema construction at module scope). Fix the cause; target under 200 ms for `/health` warm.

## Tests

Run only the test files next to what you change (`pnpm vitest run <files>`), plus `tsc --noEmit` for each touched package. Add unit tests for the cache helper (hit, miss, TTL expiry, per-user isolation, non-Workers fallback) and for the daemon backoff.

## Report

What changed per requirement, files, tests run with results, and anything not done with the reason.
