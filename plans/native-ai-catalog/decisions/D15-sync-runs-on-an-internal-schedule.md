# Catalog sync runs as an internal scheduled endpoint

## Context

Scheduled work in the API is an `/internal/...` route guarded by `requireInternalKeyOrCron` (`apps/api/src/http/internal-auth.ts`), listed in `vercel.ts` under `crons` (for example `/internal/cycles/schedule`, hourly). Projects is currently hosted on hostbox, where `vercel.ts` crons do not run; scheduled calls there are systemd timers set up by hand.

## Decision

- New route `GET /internal/ai-catalog/sync` (guard `requireInternalKeyOrCron`) runs: models.dev sync, then OpenRouter sync, then exact reconciliation. It returns the sync-run summaries. It takes a Postgres advisory lock (`pg_try_advisory_lock` with a fixed key) so two calls never overlap; a second call returns `{ skipped: 'already-running' }`.
- `vercel.ts` gets `{ path: '/internal/ai-catalog/sync', schedule: '17 * * * *' }`.
- Hostbox: the release owner adds a systemd timer calling the route hourly with the internal key, alongside the existing timers (runbook, release steps).
- Operators can run it on demand: `eight76 catalog sync` (internal key) and `pnpm ai-catalog:sync --source=models-dev|openrouter|all [--apply]` from the API package.
- `db:seed:deployment` keeps `ai-catalog:seed` (harness data and plans) and adds `ai-catalog:sync --source=all --apply`, so a fresh deploy starts with a full catalog.

## Rationale

Same pattern as every other scheduled job, safe to call twice, and callable by hand.

## Alternatives considered

- An in-process `setInterval`: does not run on serverless and duplicates on multi-instance hosts.

## Consequences

Phase 2 adds the route, lock, script and cron entry.
