---
title: Work service operations runbook
summary: Operating the 876 Work service: database migrations, invariant verification, notification and sync workers, structured logging, environment variables, and troubleshooting.
layer: operations
kind: runbook
sources:
  - apps/work-api/.env.example
  - apps/work-api/package.json
  - apps/work-api/src/workers/notifications.ts
  - apps/work-api/src/workers/sync.ts
  - apps/work-api/src/http/auth/guards.ts
  - apps/work-api/src/http/error-handler.ts
replaces:
  - /root/projects/876/docs/work-service.md
---

# Work service operations runbook

**Owner:** 876 Work (`apps/work-api`, `@876/work`)

This runbook covers deploying schema migrations, running invariant verification, operating the notification and external-sync workers, reading structured logs, and diagnosing common failures in `apps/work-api`.

## Trigger and deployment

- **Service runtime:** Express 5 API listening on `PORT` (default `4020`), backed by Prisma 7 PostgreSQL (`WORK_DATABASE_URL` pooled for runtime, `WORK_DIRECT_DATABASE_URL` direct for migrations).
- **Workers and scheduler routes:**
  - Notification dispatch: `pnpm --filter @876/work-api notifications:run` (`src/workers/notifications.ts`) or scheduler-authenticated `/v1/internal/notifications` materializes due reminders/alerts into `WorkNotificationOutbox` and dispatches to `WORK_NOTIFICATION_DISPATCH_URL` when configured.
  - External calendar sync: `pnpm --filter @876/work-api sync:run` (`src/workers/sync.ts`) or scheduler-authenticated `/v1/internal/sync` runs pull/push synchronization across active Google, Microsoft, and CalDAV connections.

## Health and dependencies

| Dependency | Check / Impact on outage |
| --- | --- |
| Work PostgreSQL (`WORK_DATABASE_URL`) | Required for all reads and writes; unapplied migrations surface as `work/internal` with `column ... does not exist` in logs. |
| Core Identity (`API_URL`) | Required for JWKS verification (`work.platform.manage`), app API keys, and session membership/entitlement checks. Unreachable Core fails every authenticated request closed. |
| WorkOS Vault / `SECURE_FIELD_KEY` | Required to seal/unseal external sync provider credentials (`WORKOS_VAULT_ENABLED=true` + `WORKOS_API_KEY` in production, or 32-byte base64 `SECURE_FIELD_KEY` locally). |
| `GET /health` | Liveness endpoint used to distinguish service outage (`<app>/work-unavailable`) from auth or migration errors. |

### Structured logs and redaction

`apps/work-api` emits single-line pino JSON logs matching Core and Billing conventions:

- Inbound `x-request-id` headers are preserved and echoed back across service hops.
- Every HTTP 500 logs an `unhandled_error` event with error name, message, and stack under the same `request_id`; callers only ever receive `work/internal`.
- Credential references, tokens, and API keys are redacted at every nesting depth, and query strings are never logged.

## Roll back and recovery

### Applying schema changes and verifying invariants

{% steps variant="numbered" %}
{% step title="Deploy Prisma migrations against the direct database URL" scope="operator" %}
Run migrations through `WORK_DIRECT_DATABASE_URL` so advisory locks are held cleanly outside the connection pooler:

{% code language="bash" title="Apply Work database migrations" %}
```bash
pnpm --filter @876/work-api db:deploy
```
{% /code %}
{% /step %}
{% step title="Run structural invariant verification" scope="operator" %}
Run `verify:work` after every migration or data backfill. It exits non-zero if any structural invariant fails:

{% code language="bash" title="Verify Work data invariants" %}
```bash
pnpm --filter @876/work-api verify:work
```
{% /code %}

`verify:work` checks: one default task list per tenant, backfilled context and assignment rows, paired scheduling timestamps and IANA timezones, event timed-vs-all-day exclusivity, primary calendar owner subscriptions, participant identity shape, alert parent and trigger exclusivity, recurrence exclusivity, outbox occurrence keys, and absence of obvious raw bearer tokens in `credential_ref`.
{% /step %}
{% step title="Run CRM backfill check only if migrating a pre-cutover environment" scope="operator" expanded=false %}
For environments that have not cut over pre-Work CRM tasks and reminders:

{% code language="bash" title="Migrate and verify pre-cutover CRM work records" %}
```bash
pnpm --filter @876/work-api migrate:crm
pnpm --filter @876/work-api verify:crm
```
{% /code %}
{% /step %}
{% /steps %}

## Limits and alerts

- **Closed-by-default scheduler tier:** When `WORK_CRON_SECRET` is unset, every scheduler-tier request is rejected with `work/unauthorized`.
- **Disabled-by-default dispatch:** When `WORK_NOTIFICATION_DISPATCH_URL` or `WORK_NOTIFICATION_DISPATCH_KEY` is unset, notification dispatch is disabled without crashing the API.
- **CalDAV SSRF protection:** Outbound CalDAV discovery and sync reject private/non-public IPs and restrict origins to `WORK_CALDAV_ALLOWED_ORIGINS` when configured.

## Known failures

| Symptom | Cause | Mitigation |
| --- | --- | --- |
| Host app shows `<app>/work-unavailable` | Work API unreachable or unhealthy. | Check `curl $WORK_API_URL/health` and host `WORK_API_URL` configuration. |
| `work/internal` on reads or writes | Unhandled exception or unapplied migration. | Search pino logs by `request_id` for `unhandled_error`; run `pnpm --filter @876/work-api db:deploy` if missing columns appear. |
| `work/unauthorized` or `api-key/insufficient-scope` at operator tier | Missing/invalid scoped token or caller lacks `work.platform.manage`, or `API_URL` cannot reach Core JWKS. | Verify the caller mints a `work.platform.manage` token (not retired `WORK_INTERNAL_KEY`) and `API_URL` is reachable. |
| `work/connection-forbidden` | Organization has a Work tenant, but the calling app's `WorkConnection` lacks the requested scope. | Re-run tenant/connection provisioning with the required scope list from `packages/work/src/integration-scopes.ts`. |
| `work/session-forbidden` | Signed-in user is unassigned, org lacks app entitlement, or user lacks required app permission. | Verify user app assignment and effective permissions in Core. |
| `work/tenant-not-found` | Organization was never provisioned into Work. | Ensure the Work tenant through Core workspace provisioning (`workspace.work.ensure`). |

## Settings and sources

| Variable | Required | Default | Secret | Purpose |
| --- | --- | --- | --- | --- |
| `WORK_DATABASE_URL` | Yes | — | Yes | Pooled PostgreSQL URL used at runtime. |
| `WORK_DIRECT_DATABASE_URL` | Yes | — | Yes | Unpooled PostgreSQL URL used for `prisma migrate deploy`. |
| `API_URL` | Yes | `http://127.0.0.1:4000` | No | Core identity API URL for JWKS, app key, and session verification. |
| `WORK_CRON_SECRET` | For scheduler | — | Yes | Bearer secret authenticating scheduler-tier calls (`<SECRET_VALUE>`). |
| `WORKOS_VAULT_ENABLED` / `WORKOS_API_KEY` | Deployed sync | `false` / — | Yes | Enables WorkOS Vault sealing for external provider tokens. |
| `SECURE_FIELD_KEY` | Dev/test sync | — | Yes | 32-byte base64 AES-GCM key fallback when Vault is disabled. |
| `WORK_GOOGLE_CLIENT_ID` / `WORK_GOOGLE_CLIENT_SECRET` / `WORK_GOOGLE_REDIRECT_URI` | For Google sync | — | Yes | Google Calendar OAuth credentials. |
| `WORK_MICROSOFT_CLIENT_ID` / `WORK_MICROSOFT_CLIENT_SECRET` / `WORK_MICROSOFT_REDIRECT_URI` / `WORK_MICROSOFT_TENANT` | For Microsoft sync | `common` (tenant) | Yes | Microsoft Graph OAuth credentials. |
| `WORK_CALDAV_ALLOWED_ORIGINS` | Optional | — | No | Comma-separated exact HTTPS origins allowed for CalDAV sync. |
| `WORK_NOTIFICATION_DISPATCH_URL` / `WORK_NOTIFICATION_DISPATCH_KEY` | For notifications | — | Yes | Provider-neutral HTTP target and key for outbox dispatch. |
| `PORT` / `DELETION_MODE` / `LOG_LEVEL` / `ENVIRONMENT` | No | `4020` / `soft` / `info` / `development` | No | Listener port, deletion mode, and logger configuration. |

{% source path="apps/work-api/.env.example" role="owner" /%}
{% source path="apps/work-api/package.json" role="owner" /%}
{% source path="apps/work-api/src/http/auth/guards.ts" symbol="createGuardResolver" role="enforcer" /%}
{% source path="apps/work-api/src/workers/notifications.ts" role="owner" /%}
{% source path="apps/work-api/src/workers/sync.ts" role="owner" /%}
