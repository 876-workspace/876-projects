# Shared cache on Workers KV

Issue: PROJ-953 (correction to `brief.md`). Repositories: `/root/projects/876-projects` and `/root/projects/876` (only `packages/projects-provider-876/` there). Edit only; do not commit, push or deploy. Another worker is editing `packages/core`, `packages/projects-hosted` and `apps/api` in `/root/projects/876`: do not touch those.

## Problem

The shared cache helpers written for `brief.md` use the Workers Cache API (`caches.default`). The Cache API has no effect on `*.workers.dev` hostnames, and every service runs on `*.eight76.workers.dev`, so nothing is ever cached across isolates.

## Current code

- `876-projects/apps/api/src/http/shared-cache.ts` (`sharedCacheGet`, `sharedCacheSet`, `sharedCached`)
- `876-projects/src/lib/auth/shared-session-cache.ts` (web app)
- `876/packages/projects-provider-876/src/providers/core/shared-cache.ts`

## Target

1. On Workers, read and write a KV namespace bound as `SHARED_CACHE` (id `4ada6009e7e941ad85804ee6741cc007`). Get the binding with `import { env } from 'cloudflare:workers'` inside a guarded dynamic import (the module does not exist outside Workers; keep the in-memory fallback there and in tests). Store JSON with `expirationTtl` = max(60, ttlSeconds): KV's minimum TTL is 60 s, so any caller asking for less than 60 s keeps only the in-memory cache.
2. Keys: `<namespace>:<sha256(key)>`, as now. Never the raw token.
3. A KV failure reads as a miss and never fails the request. Do not await the KV write on the response path: use `ctx.waitUntil` when the request context is reachable, otherwise fire and forget with a caught promise. No promise is shared across requests.
4. Add the binding to `876-projects/apps/api/wrangler.jsonc` and `876-projects/wrangler.jsonc` (web): `"kv_namespaces": [{ "binding": "SHARED_CACHE", "id": "4ada6009e7e941ad85804ee6741cc007" }]`.
5. Keep the three helpers' public functions the same so callers do not change. Update their tests for KV (mock binding: hit, miss, TTL floor at 60 s, failure as miss, fallback outside Workers).

## Also unfinished from `brief.md`

- Service tokens: reuse a minted token until 60 s before expiry across isolates through the same cache (`packages/projects-provider-876/src/providers/identity/service-token.ts`). Tokens are secrets: store them only under a key derived from the app key hash, never log them.
- Write the report `plans/workers-request-efficiency/report.md` covering both briefs: per requirement what changed, files, tests and results, and what is left.

## Tests

Only touched test files (`pnpm vitest run <files>`) and `tsc --noEmit` for touched packages, one heavy command at a time (hz-main has little memory).
