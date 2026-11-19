---
title: 876 Widgets architecture, authentication, and data models
summary: Next.js App Router layout for the Widgets service, scoped service authentication, Widgets Postgres models, and local environment validation.
layer: internals
kind: architecture
sources:
  - apps/widgets-api/prisma/schema/schema.prisma
  - apps/widgets-api/prisma/schema/notepad-note.prisma
  - apps/widgets-api/prisma/schema/notepad-collection.prisma
  - apps/widgets-api/prisma/schema/widget-audit-event.prisma
  - apps/widgets-api/src/lib/auth/scoped-auth.ts
  - apps/widgets-api/src/lib/auth/service-key.ts
  - apps/widgets-api/src/app/api/v1/notes/route.ts
  - apps/widgets-api/src/app/api/v1/collections/route.ts
  - apps/widgets-api/src/app/api/v1/admin/notes/route.ts
  - apps/widgets-api/src/app/api/v1/admin/stats/notepad/route.ts
  - packages/widgets/src/catalog.ts
  - scripts/check-widgets-env.mjs
replaces:
  - /root/projects/876/docs/widgets.md
---

# 876 Widgets architecture, authentication, and data models

`apps/widgets-api` is the exclusive database owner for widget-native persistence: Notepad notes, Notepad collections, and administrative audit events. It runs as a Next.js App Router API service backed by Prisma 7 PostgreSQL (`runtime = "nodejs"`).

## Runtime topology

{% sequence title="Host widget request flow" actors=[{id:"browser",label:"Browser"},{id:"host",label:"Host App BFF"},{id:"widgets",label:"Widgets API"},{id:"db",label:"Widgets Postgres"}] %}
{% sequence-step from="browser" to="host" label="Same-origin /api/widgets/* request (session cookie)" sync=true /%}
{% sequence-step from="host" to="host" label="Authenticate session + evaluate feature flags & permissions" sync=true /%}
{% sequence-step from="host" to="widgets" label="/api/v1/* with scoped token (widgets.service.use) + x-876-actor-user-id" sync=true /%}
{% sequence-step from="widgets" to="db" label="Prisma query/mutation (+ WidgetAuditEvent on admin writes)" sync=true /%}
{% sequence-step from="widgets" to="host" label="JSON response" sync=true /%}
{% /sequence %}

## Authentication and authorization

`apps/widgets-api` authenticates server-to-server callers through Core-issued scoped service credentials verified via `@876/core/service-auth/scoped` (`API_URL` JWKS), not a shared static `WIDGETS_SERVICE_KEY`:

- **Required scope:** `widgets.service.use` (platform-bound; `organizationId: null`, so organization-bound tokens are rejected).
- **Actor header:** `x-876-actor-user-id` identifies the acting account on every user or admin call.
- **Admin elevation:** Routes under `/api/v1/admin/*` additionally require `x-876-widget-role: admin`. The Console-only server admin client (`@876/widgets/server/admin`) sends this header only after Console verifies the operator's `console:widgets` permission.
- **Host attribution:** Optional `x-876-widget-host` header records which host created a note (`console`, `billing`, `couriers`, `enterprise`, or `876` in `service-key.ts`; `invoice` is present in `packages/widgets/src/catalog.ts` `WidgetHost` while `service-key.ts` does not list `invoice` in `KNOWN_WIDGET_HOSTS`).

## API routes

| Route | Access | Purpose |
| --- | --- | --- |
| `GET /api/health` | Unauthenticated | Service health probe. |
| `GET / POST /api/v1/notes` | Service (`widgets.service.use`) | List or create account-owned Notepad notes. |
| `PATCH / DELETE /api/v1/notes/:id` | Service (`widgets.service.use`) | Update or delete one note owned by `actorUserId`. |
| `GET / POST /api/v1/collections` | Service (`widgets.service.use`) | List or create Notepad topic collections. |
| `PATCH / DELETE /api/v1/collections/:id` | Service (`widgets.service.use`) | Rename, recolor, or delete a Notepad collection (`onDelete: SetNull` on notes). |
| `GET /api/v1/admin/notes` | Service + `x-876-widget-role: admin` | List notes across accounts for Console administration. |
| `PATCH / DELETE /api/v1/admin/notes/:id` | Service + `x-876-widget-role: admin` | Edit or delete any note; writes a `WidgetAuditEvent` in the same transaction. |
| `GET /api/v1/admin/stats/notepad` | Service + `x-876-widget-role: admin` | Aggregate Notepad statistics for Console dashboards. |

## Persistence models

{% entity name="NotepadNote" entityKey="data-model:apps/widgets-api/NotepadNote" kind="data-model" owner="widgets-api" %}
Account-owned rich-text note (`Editor.js` body), optionally grouped into a `NotepadCollection`.

{% attribute name="id" type="string" required=true %}
Note identifier.
{% /attribute %}

{% attribute name="ownerAccountId" type="string" required=true %}
Opaque Core account ID of the note owner.
{% /attribute %}

{% attribute name="collectionId" type="string" nullable=true %}
Optional foreign key to `notepad_collections` (`onDelete: SetNull`).
{% /attribute %}

{% attribute name="title" type="string" required=true %}
Note title.
{% /attribute %}

{% attribute name="body" type="string" required=true %}
Serialized Editor.js rich-text payload.
{% /attribute %}

{% attribute name="color" type="string" nullable=true %}
Optional note accent color token.
{% /attribute %}

{% attribute name="pinned" type="boolean" required=true default=false %}
Whether the note is pinned to the top of the user's list.
{% /attribute %}

{% attribute name="sourceHost" type="string" nullable=true secondary=true %}
Host application where the note was created.
{% /attribute %}

{% attribute name="legacyConvexId" type="string" nullable=true secondary=true %}
Unique legacy document ID from the one-time Convex-to-Postgres migration.
{% /attribute %}

{% source path="apps/widgets-api/prisma/schema/notepad-note.prisma" symbol="NotepadNote" role="owner" /%}
{% /entity %}

| Table | Key constraints / indexes | Purpose |
| --- | --- | --- |
| `notepad_notes` | Unique `legacy_convex_id`; indexes on `(owner_account_id, updated_at DESC)`, `(owner_account_id, collection_id, updated_at DESC)`, `(updated_at DESC)`. | Account-owned Notepad records. |
| `notepad_collections` | Unique `(owner_account_id, name)`; index on `(owner_account_id, updated_at DESC)`. | User-defined topic folders for notes. |
| `widget_audit_events` | Indexes on `(widget_id, occurred_at)` and `(resource_id, occurred_at)`. | Transactional audit log of admin mutations (`actorUserId`, `targetOwnerAccountId`, `action`, `resourceId`). |

## Package layout and environment checks

- `@876/widgets` owns `src/catalog.ts`, `src/service.ts` (`@876/widgets/service`), `src/operator.ts` (`@876/widgets/operator`), `src/server/` (`@876/widgets/server` and Console-only `@876/widgets/server/admin`), `src/react/` (`@876/widgets/react` shared dock, popout, provider, `notepadDockEntry`), and `src/notepad/` (`@876/widgets/browser` browser client, shared Zod schemas, React panel). It never opens a database connection and never imports another domain SDK.
- `@876/work-widget` depends on `@876/widgets` and `@876/work` and exports `createWorkWidgetDockEntry`.
- `pnpm widgets:env:check [api|console|invoice|billing|all] [--process]` (`scripts/check-widgets-env.mjs`) validates:
  - `apps/widgets-api`: `WIDGETS_DATABASE_URL` (PostgreSQL or Prisma Accelerate URL) and `WIDGETS_DIRECT_DATABASE_URL` (direct PostgreSQL URL for Prisma CLI). `API_URL` is also required by `apps/widgets-api/.env.example` for JWKS verification.
  - Hosts (`apps/console`, `apps/invoice`): `WIDGETS_API_URL` is an HTTP(S) URL (with explicit port if `.railway.internal`), and `WIDGETS_DATABASE_URL` is absent.

## Used by

{% used-by targets=["concept:WID/shared-widgets-platform"] %}
- Console host dock and Console Widgets administration (`apps/console`).
- 876 Invoice dock hosting 876 Calendar (`apps/invoice` + `packages/work-widget`).
{% /used-by %}

## Implementation and decisions

{% source path="apps/widgets-api/prisma/schema/schema.prisma" role="owner" /%}
{% source path="apps/widgets-api/src/lib/auth/scoped-auth.ts" symbol="authorizeWidgetsScope" role="enforcer" /%}
{% source path="apps/widgets-api/src/lib/auth/service-key.ts" symbol="requireWidgetsService" role="enforcer" /%}
{% source path="packages/widgets/src/catalog.ts" symbol="isWidgetEnabled" role="enforcer" /%}
{% source path="scripts/check-widgets-env.mjs" role="enforcer" /%}
