# AI catalog sync on Workers

Issue: PROJ-986. Report: `plans/catalog-sync-and-request-volume/reports/01-catalog-sync-on-workers.md`.

## Cause (reproduced 2026-12-19 in local workerd with this Worker's flags)

`apps/api/src/modules/ai-catalog/sources/catalog-fetch.ts` calls `fetch(url, { redirect: 'error', … })`. `apps/api/wrangler.jsonc` has `compatibility_flags: ["nodejs_compat", "global_fetch_strictly_public"]`, so workerd throws `TypeError: Invalid redirect value … enable the fetch_redirect_error compatibility flag.` Every hourly run logs `ai_catalog_models_dev_fetch_failed_after_prior_success` and `ai_catalog_openrouter_sync_failed` with `{"err":{}}` (the Error serialises to `{}`) and `GET /internal/ai-catalog/sync` still returns 200.

## Do

1. Add `fetch_redirect_error` to `apps/api/wrangler.jsonc` compatibility flags. Check every other Worker config in this repo (`apps/*/wrangler.jsonc`) for the same gap where code uses `redirect: 'error'`.
2. Make these loggers serialise errors (message, name, stack, cause) — fix at the shared logger/serializer if errors log as `{}` generally, else at these call sites.
3. When every source fails, the sync route must return a non-2xx status (so the scheduler logs it) with a safe error body. Partial success stays 200 and lists failures.
4. Add a test for each.

## Scope

`apps/api/wrangler.jsonc` (and other wrangler configs only for the same flag), `apps/api/src/modules/ai-catalog/**`, the shared logger serializer if that is where `{}` comes from.

## Verify

`pnpm --filter <api package> test` for touched files and `tsc --noEmit` for the API package. Do not deploy.

## Rules

Read `AGENTS.md`. Do not commit, push, deploy, run migrations or write to any database. No run logs or scratch files.
