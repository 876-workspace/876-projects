# Error tracking for the Projects web app and API

Issue: PROJ-1059 (related: PROJ-1022 "Load failed", PROJ-1058)
Worker: Codex Sol medium, powerhouse
Branch: `feat/projects-error-tracking` from `origin/main` of 876-workspace/876-projects. Do not commit, push or rewrite history. Report to `/root/cx-error-tracking-report.md`.

## Problem
The owner sees "Something went wrong · Load failed" on iPhone several times a day. Nothing records it. `src/app/(app)/error.tsx` only renders the message and digest. Projects has no error reporting at all. The cause found on 2026-12-20 was API calls stalling to the SDK's 15 s timeout (PROJ-1058), which only Cloudflare analytics showed.

## Hosting (read first)
- Web: Next.js 16.3.1 on Cloudflare Workers through `@opennextjs/cloudflare` (`open-next.config.ts`, root `wrangler.jsonc`, Worker `876-projects`). `src/instrumentation-client.ts` exists (hydration diagnostics only). Read `node_modules/next/dist/docs/` for instrumentation before changing it.
- API: Express on Cloudflare Workers, `apps/api/src/worker.ts`, `apps/api/wrangler.jsonc` (Worker `876-projects-api`, Hyperdrive, `observability.enabled`).
- The other 876 apps use Sentry: `@sentry/nextjs` with `instrumentation-client.ts` plus `sentry.server.config.ts` and `sentry.edge.config.ts` (DSN from `NEXT_PUBLIC_SENTRY_DSN` / `SENTRY_DSN`, `sendDefaultPii: false`, `tracesSampleRate` 0.1 in production, replays off, a `beforeSend` that scrubs sensitive fields). Projects is a separate repository and has no `@876/telemetry`; write a small local scrubber that drops request bodies, cookies, authorization headers and query strings.

## Change
1. Web, browser: initialise Sentry in `src/instrumentation-client.ts` (keep the hydration call), DSN `NEXT_PUBLIC_SENTRY_DSN`; when it is unset, Sentry stays off and nothing breaks. Export `onRouterTransitionStart`.
2. Web, error boundaries: `src/app/(app)/error.tsx` and `src/app/(app)/projects/[projectId]/software/error.tsx` (and `global-error.tsx` if present, or add it per the Next docs) call `Sentry.captureException(error, { tags: { route, digest } })` once per error. Do not change what they render.
3. Web, server: use the Sentry SDK that works on Cloudflare Workers with OpenNext (check `@sentry/nextjs` support for the edge/Workers runtime versus `@sentry/cloudflare`; pick the supported one and say why). Report server render and route handler errors, DSN `SENTRY_DSN`.
4. API Worker: wrap the fetch handler with `@sentry/cloudflare` `withSentry` (DSN from the `SENTRY_DSN` binding, unset = off). Report unhandled errors, and also send a warning event for any request slower than 10 s with method, route pattern (IDs replaced by `:id`), status and duration. Never include bodies, tokens or headers.
5. Add `SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN` to the env documentation or example env file the repository already uses. Do not set real DSN values; the owner adds them.
6. Use pnpm only. Add dependencies to the right package.json files; keep the lockfile consistent (`pnpm install`).

## Tests
- Error boundary calls `captureException` with the route and digest.
- API slow-request reporter sends one warning for a request over 10 s and none under it; the route pattern replaces IDs; no body or header is sent.
- Scrubber drops authorization, cookie, body and query string.
- With no DSN, init is skipped.

## Checks
- `pnpm exec vitest run` on each new or changed test file
- `pnpm exec tsc --noEmit -p .` and `pnpm --dir apps/api exec tsc --noEmit`
- `pnpm --dir apps/api exec vitest run` on the API test files you touched
- A web build is not required; say if you could not verify Workers compatibility.
