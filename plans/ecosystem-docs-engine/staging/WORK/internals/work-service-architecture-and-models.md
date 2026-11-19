---
title: 876 Work architecture, authentication tiers, and sync providers
summary: Persistence graph, Express route modules, scoped authentication tiers, notification outbox, and Google, Microsoft, and CalDAV sync providers in the Work service.
layer: internals
kind: architecture
sources:
  - apps/work-api/prisma/schema/work.prisma
  - apps/work-api/prisma/schema/calendar.prisma
  - apps/work-api/prisma/schema/sync.prisma
  - apps/work-api/prisma/schema/tenant.prisma
  - apps/work-api/prisma/schema/connection.prisma
  - apps/work-api/src/http/routes.ts
  - apps/work-api/src/http/auth/guards.ts
  - apps/work-api/src/http/auth/scoped-auth.ts
  - apps/work-api/src/providers/sync/google.ts
  - apps/work-api/src/providers/sync/microsoft.ts
  - apps/work-api/src/providers/sync/caldav.ts
  - apps/work-api/src/providers/sync/caldav-network.ts
  - packages/work/package.json
  - packages/work-widget/src/index.ts
replaces:
  - /root/projects/876/docs/architecture/019-work-service-and-productivity-plane.md
  - /root/projects/876/docs/work-service.md
---

# 876 Work architecture, authentication tiers, and sync providers

`apps/work-api` is an Express 5 + Prisma 7 service (default port `4020`) owning its own PostgreSQL database. It is consumed through bounded entrypoints in `@876/work` (`./operator`, `./service`, `./integration`, `./session`, `./browser`) and surfaced in hosts via `@876/work-widget` and controlled `@876/ui` panels.

## Resource hierarchy

| Entity | Schema file | Role |
| --- | --- | --- |
| `WorkTenant` | `tenant.prisma` | Tenant root keyed by opaque `organizationId` (no duplicated identity). |
| `WorkConnection` | `connection.prisma` | Per-tenant, per-app integration scope grant. |
| `WorkTaskList` / `WorkTask` | `work.prisma` | Task containers, stable `uid`, subtasks, `OPEN..FAILED` statuses, native importance (plus transitional opaque `priorityId`), start/due timestamps + IANA timezone, duration, percent complete. |
| `WorkTaskLink` / `WorkTaskAssignment` | `work.prisma` | Canonical multi-context links and multi-assignee delegation rows (single `context_*` and `assignee_id` columns remain as compatibility projections). |
| `WorkReminder` / `WorkAlert` / `WorkRecurrenceRule` | `work.prisma` | Standalone reminders, task/event-attached alerts (mutually exclusive absolute vs relative trigger), and structural RFC 5545 recurrence rules. |
| `WorkNotificationOutbox` | `work.prisma` | Idempotent notification dispatch queue keyed by recurrence occurrence so retries never duplicate delivery. |
| `WorkCalendar` / `WorkCalendarSubscription` | `calendar.prisma` | Shared calendar objects split from per-user subscription settings (role, visibility, color, default reminders); non-deletable primary calendar seeded per user on first touch. |
| `WorkEvent` / `WorkEventParticipant` | `calendar.prisma` | Timed (`startAt`/`endAt`/`timeZone`) or all-day (`startDate`/`endDate`) events enforced by DB check constraints, optional opaque context, and participant projections. |
| `WorkSyncConnection` / `WorkSyncMapping` | `sync.prisma` | External sync accounts with sealed credential references, sync cursors, and local-to-remote UID/ETag/content-hash mappings. |

## Mounted route groups

- **Public OAuth callback:** `/v1/sync/oauth` (verified via single-use hashed state bound to the exact sync connection and provider).
- **Operator tenant lifecycle:** `/v1/tenants`.
- **Organization-scoped resources (`/v1/organizations/:organizationId/...`):** `task-lists`, `tasks`, `tasks/:taskId/links`, `tasks/:taskId/assignments`, `reminders`, `recurrence-rules`, `alerts`, `calendars`, `calendars/:calendarId/subscriptions`, `events`, `events/:eventId/participants`, `my-work`, `resource-work`, `sync-connections`, `sync-connections/:connectionId/mappings`, and `exports` (iCalendar / JSCalendar).
- **Scheduler and internal workers (`/v1/internal/...`):** `/v1/internal/notifications` and `/v1/internal/sync`.

## Authentication and authority tiers

`apps/work-api/src/http/auth/guards.ts` enforces strict single-credential authentication per request (`readCredentials` rejects requests presenting multiple credentials):

| Tier | Credential & Verification | Notes |
| --- | --- | --- |
| **Operator** | Core-issued scoped service credential (`work.platform.manage`, `organizationId: null`) verified via `@876/core/service-auth/scoped` against `API_URL` JWKS. | Replaces static `WORK_INTERNAL_KEY`. Sets `platformAdmin: true`. |
| **Integration** | Core-verified scoped app credential (`authorizeWorkScope` for the route scope and `organizationId`) + active `WorkConnection` carrying explicit tenant-granted scopes (`packages/work/src/integration-scopes.ts`). | Each app receives a named scope subset (CRM excludes provider sync scopes). |
| **Session** | Core-verified scoped app credential + user `Bearer` token verified against Core identity (`HttpIdentityGateway`) for active app membership, entitlement, and effective permissions (`some` or `all`). | Used by host BFFs acting as a signed-in user (such as 876 Calendar in Invoice). |
| **Scheduler** | `Authorization: Bearer <WORK_CRON_SECRET>` compared in constant time (`secretsMatch`). | Unset `WORK_CRON_SECRET` closes the scheduler tier completely. |

## External calendar synchronization and credential sealing

Provider adapters are implemented under `apps/work-api/src/providers/sync/`:

- **Google Calendar (`google.ts` + `oauth.ts`):** OAuth client configured with `WORK_GOOGLE_CLIENT_ID`, `WORK_GOOGLE_CLIENT_SECRET`, and `WORK_GOOGLE_REDIRECT_URI`.
- **Microsoft Graph (`microsoft.ts` + `oauth.ts`):** OAuth client configured with `WORK_MICROSOFT_CLIENT_ID`, `WORK_MICROSOFT_CLIENT_SECRET`, `WORK_MICROSOFT_REDIRECT_URI`, and `WORK_MICROSOFT_TENANT` (default `common`).
- **CalDAV (`caldav.ts`, `caldav-codec.ts`, `caldav-network.ts`):** Enforces a public-IP outbound SSRF policy and optional exact HTTPS origin allowlist (`WORK_CALDAV_ALLOWED_ORIGINS`).
- **Credential sealing:** Provider credentials are never stored plaintext in business rows. Work seals them using WorkOS Vault (`WORKOS_VAULT_ENABLED=true` + `WORKOS_API_KEY`) in deployed environments or 32-byte base64 `SECURE_FIELD_KEY` in development/tests.

## Shared packages and host surfaces

- `@876/work` (`packages/work`): contracts and bounded clients (`./operator`, `./service`, `./integration`, `./session`, `./browser`). Product apps compose bounded clients in server BFFs — never the retired universal `$876` facade.
- `@876/work-widget` (`packages/work-widget`): 876 Calendar widget panel and `createWorkWidgetDockEntry` built on `@876/widgets` and `@876/work`, mounted in 876 Invoice behind `my-work.view` and `invoice-widgets-work`.
- `@876/ui`: controlled presentation surfaces (`work-task-list`, `work-agenda`, `work-calendar-list`) owning zero persistence.

## Used by

{% used-by targets=["concept:WORK/how-876-work-works", "runbook:WORK/work-service-runbook"] %}
- CRM request task, reminder, and schedule adapters (`apps/crm-api/src/modules/{tasks,reminders,events}`).
- 876 Invoice 876 Calendar dock widget (`apps/invoice`, `packages/work-widget`).
- Console workspace orchestration and Core provisioning (`apps/api/src/services/workspace.ts`).
{% /used-by %}

## Implementation and decisions

{% source path="apps/work-api/src/http/routes.ts" symbol="buildRoutes" role="owner" /%}
{% source path="apps/work-api/src/http/auth/guards.ts" symbol="createGuardResolver" role="enforcer" /%}
{% source path="apps/work-api/src/http/auth/scoped-auth.ts" symbol="authorizeWorkScope" role="enforcer" /%}
{% source path="apps/work-api/src/providers/sync/google.ts" role="owner" /%}
{% source path="apps/work-api/src/providers/sync/microsoft.ts" role="owner" /%}
{% source path="apps/work-api/src/providers/sync/caldav.ts" role="owner" /%}
{% source path="apps/work-api/src/workers/notifications.ts" role="owner" /%}
{% source path="apps/work-api/src/workers/sync.ts" role="owner" /%}
{% decision id="ADR-019" summary="Work owns tasks, reminders, calendars, events, recurrence, alerts, and external calendar sync" status="accepted" /%}
