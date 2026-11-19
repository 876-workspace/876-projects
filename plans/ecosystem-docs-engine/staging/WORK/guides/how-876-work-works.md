---
title: How 876 Work works
summary: The shared organization-scoped productivity plane for tasks, reminders, calendars, events, alerts, recurrence, My Work aggregation, and external calendar sync.
layer: guides
kind: concept
sources:
  - apps/work-api/prisma/schema/work.prisma
  - apps/work-api/prisma/schema/calendar.prisma
  - apps/work-api/prisma/schema/sync.prisma
  - apps/work-api/src/http/routes.ts
  - packages/work/src/index.ts
  - packages/work-widget/src/index.ts
replaces:
  - /root/projects/876/docs/architecture/019-work-service-and-productivity-plane.md
  - /root/projects/876/docs/work-service.md
---

# How 876 Work works

876 Work is the canonical platform service for organization-scoped productivity primitives: task lists, tasks, assignments, standalone reminders, calendars, per-user calendar subscriptions, events, participants, attached alerts, recurrence rules, and external calendar synchronization.

## Definition

A task, reminder, or calendar event created against a CRM request, invoice action item, or support item is one productivity concept with a host context — not a separate domain table in each product application.

- **Work owns the productivity record:** All tasks, reminders, calendars, events, alerts, and recurrence state live in the Work service database.
- **Host apps own the context:** A host attaches an opaque `{ service, resource, id }` link to a Work task or event (for example a CRM request). Work indexes that reference for lookup without resolving it or adding cross-database foreign keys.
- **Work workspace is not a standalone product entitlement:** Ensuring a Work tenant during organization provisioning creates shared infrastructure, not a standalone product subscription.

## Invariants

- **Derived overdue status:** Tasks use the statuses `OPEN`, `IN_PROGRESS`, `WAITING`, `DEFERRED`, `DONE`, `CANCELLED`, and `FAILED`. `OVERDUE` is always computed from due time and completion state — never stored as a mutable status.
- **Standalone reminders vs attached alerts:** A **Reminder** is a standalone user item with no required parent. An **Alert** belongs to exactly one Task or Event and schedules a notification trigger (absolute or relative, never both).
- **Calendar vs per-user subscription:** A **Calendar** stores shared metadata and owns events. A **Calendar Subscription** stores one row per user per calendar for role, visibility, color, and default reminder preferences. Each user receives a non-deletable primary calendar automatically on first touch.
- **Timed vs all-day event exclusivity:** An event is either timed (start timestamp, end timestamp, and an IANA time zone) or all-day (start date and end date). Database constraints reject mixed shapes.
- **Named IANA timezones only:** Recurring schedules and timed timestamps use named IANA zones (such as `America/Jamaica`) and structural RFC 5545 recurrence rules rather than fixed UTC offsets or fixed-second arithmetic.
- **Standards-based interoperability:** Resources follow JSCalendar (RFC 8984) semantics and assign a stable unique identifier (UID) at creation time so iCalendar (RFC 5545) export and external provider sync work deterministically.
- **My Work is a read model:** My Work aggregates assigned tasks, reminders, and subscribed calendar events without introducing a separate source-of-truth table.
- **Widgets are surfaces, not databases:** Shared productivity widgets (such as 876 Calendar mounted in 876 Invoice) declare external data ownership and never write Work state into the Widgets database.
- **Isolated failure behavior:** A Work service outage never takes down a host product's page; the host panel renders a non-blocking error state without leaking raw upstream error messages.

## Relationships

| Service / Layer | Responsibility |
| --- | --- |
| **Core Identity** | Organizations, users, memberships, entitlements, and scoped service credentials. |
| **CRM & Product Apps** | Domain records (such as CRM requests) and thin same-origin BFF routes that call Work through bounded clients. |
| **876 Work** | Tasks, links, assignments, reminders, calendars, subscriptions, events, participants, alerts, recurrence, notification outbox, iCalendar/JSCalendar export, and external calendar sync (Google, Microsoft, CalDAV). |
| **Widgets & Shared UI** | Reusable controlled task, agenda, calendar, and dock panels that render Work resources passed as props. |

## Examples

### Joining an application to Work

1. Choose the required caller tier: **integration** (app acting for an organization with explicit Work connection scopes), **session** (signed-in user verified against Core app membership and permissions), or **operator** (Console and platform orchestration only).
2. Define a minimal, explicit scope subset for the app in the Work scope registry rather than requesting broad scopes.
3. Ensure the organization's Work tenant and scoped app connection idempotently during organization provisioning.
4. Connect through the bounded Work client entrypoints (integration, session, service, or operator) from the host's server BFF — never expose credentials to the browser and never create app-local `tasks` or `events` tables.
5. Attach opaque `{ service, resource, id }` context links to tasks or events created against host records, and reuse the shared controlled Work UI surfaces.

{% under-the-hood title="Under the hood" targetEntity="service:apps/work-api" %}
`apps/work-api` runs Express 5 with Prisma 7 PostgreSQL across five schema files (`tenant`, `connection`, `work`, `calendar`, `sync`). Provider sync adapters for Google, Microsoft, and CalDAV seal credentials with WorkOS Vault or local AES-GCM encryption (`SECURE_FIELD_KEY`) and enforce public-IP and origin allowlist guards for CalDAV.

{% source path="apps/work-api/src/http/routes.ts" symbol="buildRoutes" role="owner" /%}
{% source path="apps/work-api/src/http/auth/guards.ts" symbol="createGuardResolver" role="enforcer" /%}
{% source path="apps/work-api/src/providers/sync/factory.ts" role="owner" /%}
{% decision id="ADR-019" summary="876 Work owns all organization-scoped tasks, reminders, calendars, events, and scheduling" status="accepted" /%}
{% /under-the-hood %}
