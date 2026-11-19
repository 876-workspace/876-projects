---
title: Personalization data models and identity verification
summary: Database schema, locking semantics, scope encoding, and Core Identity verification inside the Personalization service.
layer: internals
kind: data-model
sources:
  - apps/personalization-api/prisma/schema.prisma
  - apps/personalization-api/src/app.ts
  - apps/personalization-api/src/identity.ts
  - packages/personalization/src/preferences.ts
  - packages/personalization/src/views.ts
  - packages/personalization/src/session.ts
replaces:
  - /root/projects/876/docs/architecture/033-personalization.md
---

# Personalization data models and identity verification

The Personalization service owns an isolated PostgreSQL datastore with two models (`UserPreference` and `UserViewPreference`). Both tables reference `userId` and organization IDs as opaque strings with no foreign keys to Core tables.

## The UserPreference entity

{% entity name="UserPreference" entityKey="data-model:apps/personalization-api/UserPreference" kind="data-model" owner="personalization-api" %}
Stores a single typed JSON preference value scoped to a user and scope key.

{% attribute name="id" type="string" required=true %}
CUID primary key.
{% /attribute %}

{% attribute name="userId" type="string" required=true %}
Opaque Core user ID derived from the verified session token.
{% /attribute %}

{% attribute name="scopeKey" type="string" required=true %}
Encoded scope string: `global`, `app:<appKey>`, or `app:<appKey>:org:<organizationId>`.
{% /attribute %}

{% attribute name="key" type="string" required=true %}
Dot-separated preference key (max 160 characters).
{% /attribute %}

{% attribute name="value" type="Json" required=true %}
Arbitrary JSON value capped at 16 KB serialized UTF-8 bytes; JSON `null` is stored via `Prisma.JsonNull`.
{% /attribute %}

{% attribute name="createdAt" type="DateTime" required=true secondary=true %}
Creation timestamp.
{% /attribute %}

{% attribute name="updatedAt" type="DateTime" required=true secondary=true %}
Last modification timestamp.
{% /attribute %}

{% source path="apps/personalization-api/prisma/schema.prisma" symbol="UserPreference" role="owner" /%}
{% /entity %}

## The UserViewPreference entity

{% entity name="UserViewPreference" entityKey="data-model:apps/personalization-api/UserViewPreference" kind="data-model" owner="personalization-api" %}
Stores a user's default view and favorite view references for one application resource.

{% attribute name="id" type="string" required=true %}
CUID primary key.
{% /attribute %}

{% attribute name="userId" type="string" required=true %}
Opaque Core user ID.
{% /attribute %}

{% attribute name="scopeKey" type="string" required=true %}
Encoded scope string: `app:<appKey>` or `app:<appKey>:org:<organizationId>`. Global scope is never written or read for view preferences.
{% /attribute %}

{% attribute name="resourceKey" type="string" required=true %}
Dot-separated resource key owned by the app (for example `users` or `organizations`).
{% /attribute %}

{% attribute name="defaultViewRef" type="string" nullable=true %}
Optional default view reference (`system:<id>` or `saved:<id>`).
{% /attribute %}

{% attribute name="favoriteViewRefs" type="string[]" required=true %}
Ordered list of unique favorite view references (maximum 100 entries).
{% /attribute %}

{% source path="apps/personalization-api/prisma/schema.prisma" symbol="UserViewPreference" role="owner" /%}
{% /entity %}

## Indexes and constraints

| Table | Constraint / Index | Columns | Purpose |
| --- | --- | --- | --- |
| `user_preferences` | Unique | `(user_id, scope_key, key)` | Idempotent upserts and exact-scope deletes. |
| `user_preferences` | Index | `(user_id, scope_key)` | Batch preference resolution across scope precedence keys. |
| `user_view_preferences` | Unique | `(user_id, scope_key, resource_key)` | Single aggregate row per user, scope, and resource; targeted by `FOR UPDATE` row lock. |

## Concurrency and inheritance rules

{% rule id="pers-view-atomic-lock" name="Atomic view preference updates" status="specified" %}
Every view mutation runs inside a Prisma transaction that creates the row if absent (seeding organization favorites from the app-level row on first write), locks it with `SELECT id ... FOR UPDATE`, updates `favoriteViewRefs` or `defaultViewRef`, and rejects writes exceeding 100 favorites.
{% source path="apps/personalization-api/src/app.ts" symbol="createApp" line=292 role="enforcer" /%}
{% /rule %}

## Identity verification sequence

{% sequence title="Personalization request verification" actors=[{id:"app",label:"Product App BFF"},{id:"pers",label:"Personalization API"},{id:"core",label:"Core API"},{id:"db",label:"Personalization DB"}] %}
{% sequence-step from="app" to="pers" label="Request with x-876-api-key, Bearer token, optional x-876-organization-id" sync=true /%}
{% sequence-step from="pers" to="core" label="GET /users/me and GET /apps/current (5s timeout)" sync=true /%}
{% sequence-step from="pers" to="core" label="GET /organizations/:orgId/apps/:appId/members/me (when org header set)" sync=true /%}
{% sequence-step from="pers" to="db" label="Read or lock-and-update user preference row" sync=true /%}
{% sequence-step from="pers" to="app" label="JSON envelope with Cache-Control: private, no-store" sync=true /%}
{% /sequence %}

## What we store

Personalization stores private UI choices keyed by opaque `userId`. No credentials, payment data, or shared tenant records are stored. Automated cross-service deletion when a Core user is purged is not yet implemented; when built, it must run through the platform lifecycle mechanism rather than cross-database queries.

## Used by

{% used-by targets=["guide:PERS/how-personalization-works", "endpoint:PERS/personalization-api"] %}
- Console Users and Organizations views via the Console personalization BFF client (`apps/console/src/lib/clients/personalization/index.ts`).
- Console design-system view toolbar and `useViewPreference` hook (`apps/console/src/design-system/data/use-view-preference.ts`), wrapping `useViewPreferences` from `@876/personalization/react`.
{% /used-by %}

## Implementation and decisions

{% source path="apps/personalization-api/prisma/schema.prisma" role="owner" /%}
{% source path="apps/personalization-api/src/app.ts" symbol="createApp" role="owner" /%}
{% source path="apps/personalization-api/src/identity.ts" symbol="authenticate" role="enforcer" /%}
{% source path="apps/personalization-api/src/identity.ts" symbol="canUseOrganization" role="enforcer" /%}
{% source path="packages/personalization/src/preferences.ts" symbol="resolvePreferences" role="owner" /%}
{% source path="packages/personalization/src/session.ts" symbol="createPersonalizationSessionClient" role="caller" /%}
{% decision id="ADR-033" summary="Personalization runs as a bounded service with its own datastore and never grants resource access" status="accepted" /%}
