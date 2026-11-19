---
title: Console RBAC storage, guards, and adoption pattern
summary: Internals of console_members, request-scoped AccessContext resolution, subtractive staff checks, and the shared app RBAC contract.
layer: internals
kind: permissions
sources:
  - apps/console/prisma/schema/user.prisma
  - apps/console/src/lib/auth/access-context.ts
  - apps/console/src/lib/auth/guards.ts
  - apps/console/src/lib/auth/route-guard.ts
  - apps/console/src/lib/auth/guard-coverage.test.ts
  - packages/core/src/access/index.ts
  - packages/core/src/access/catalogs.ts
replaces:
  - /root/projects/876/docs/architecture/013-console-access-control.md
---

# Console RBAC storage, guards, and adoption pattern

876 standardizes the **policy representation and resolution** across every app while letting each app's access tier dictate where role assignments are persisted. Operator-tier Console persists roles and grants in its own PostgreSQL schema; organization-tier products persist roles and assignments in Core `apps/api`.

## The Member grant entity

{% entity name="Member" entityKey="data-model:apps/console/Member" kind="data-model" owner="console" %}
Represents one Core user's access grant to 876 Console (`console_members`). Keyed directly by the opaque Core `user_id` with no cross-service foreign key.

{% attribute name="userId" type="string" required=true %}
Primary key matching the opaque Core user ID (`user_*`).
{% /attribute %}

{% attribute name="roleName" type="string" required=true %}
Foreign key to Console's `Role.name` (`onUpdate: Cascade`).
{% /attribute %}

{% attribute name="status" type="enum" required=true default="active" %}
Grant lifecycle state.

  {% enum-value value="active" default=true %}Grant is eligible for permission resolution.{% /enum-value %}
  {% enum-value value="suspended" %}Grant resolves zero permissions and is denied at guards.{% /enum-value %}
{% /attribute %}

{% attribute name="affiliation" type="enum" required=true default="staff" %}
Operator relationship to 876. Never acts as a standalone authorization gate.

  {% enum-value value="staff" default=true %}Efesto employee; triggers subtractive `verifyStaffEmployment` check against `CONSOLE_STAFF_ORGANIZATION_ID`.{% /enum-value %}
  {% enum-value value="contractor" %}Non-employee contractor; requires `expiresAt` and `justification`.{% /enum-value %}
  {% enum-value value="external" %}External auditor, regulator, or partner reviewer; requires `expiresAt` and `justification`.{% /enum-value %}
{% /attribute %}

{% attribute name="title" type="string" nullable=true secondary=true %}
Free-text position for non-staff operators. Staff position resolves from Enterprise employee profiles without N+1 fetches.
{% /attribute %}

{% attribute name="expiresAt" type="BigInt" nullable=true secondary=true %}
Unix timestamp in seconds. Expired grants — and any `contractor` or `external` grant with `expiresAt === null` — fail closed at the guard.
{% /attribute %}

{% attribute name="justification" type="string" nullable=true secondary=true %}
Audit trail explanation required for `contractor` and `external` grants.
{% /attribute %}

{% attribute name="invitedBy" type="string" nullable=true secondary=true %}
Opaque Core user ID of the operator who created the grant.
{% /attribute %}

{% source path="apps/console/prisma/schema/user.prisma" symbol="Member" role="owner" /%}
{% /entity %}

## Request-scoped resolution

`resolveAccessContext(userId)` (`apps/console/src/lib/auth/access-context.ts`) is wrapped in `React.cache` with a primitive string argument so repeated calls inside one RSC render share one lookup:

1. Loads the grant via `resolveConsoleGrant(userId)` (`records.team.retrieve(userId)`). Returns `null` if absent.
2. When `member.status === 'active'`, calls `resolveEffectivePermissions` intersecting the role's stored permission keys against `OPERATOR_PERMISSIONS` (`operatorPermissions(consolePermissionCatalog)`), which dynamically combines Console's own catalog with every product's projected operator keys.
3. Fetches active feature rollout keys via `getConsoleFeatureKeys(userId)` inside a `try/catch` so a feature-provider outage yields `features: []` without discarding valid operator permissions.
4. Returns `{ subject: { userId }, permissions, features, addons: [], experiments: {} }`. (`experiments` remains reserved for presentation-only PostHog experiment variants.)

## Subtractive staff verification rule

{% rule id="cons-subtractive-staff-check" name="Staff employment check fails open only on provider error" status="specified" %}
When `CONSOLE_STAFF_ORGANIZATION_ID` is set, `verifyStaffEmployment` checks the user's membership in that organization. Missing or inactive membership denies access; a provider or network error returns `null`, logs a Sentry warning (`category: console_access`), and preserves the valid Console grant.
{% source path="apps/console/src/lib/auth/guards.ts" symbol="verifyStaffEmployment" line=85 role="enforcer" /%}
{% decision id="ADR-013" status="accepted" /%}
{% /rule %}

## Adopting the pattern in a new 876 app

1. **Declare the permission catalog:** Add the app's `AppPermissionCatalog` in `packages/core/src/access/catalogs.ts` under the real app slug. Persisted permission strings are stable identifiers.
2. **Choose storage by access tier:** Operator-tier apps store grants locally; org-tier products store roles and assignments in Core `app-access`.
3. **Build request-scoped `AccessContext`:** Intersect stored grants with the catalog, evaluate feature flags once, and isolate experiments outside `can()`.
4. **Declare plain-data navigation:** Use `defineNavigation` with string icon keys and `requires` clauses, filtering server-side before passing items to client shell components so hidden routes never enter RSC payloads.
5. **Enforce drift tests:** Add a navigation-to-route binding test asserting every gated nav entry matches its destination guard, plus a route-handler guard coverage test (`apps/console/src/lib/auth/guard-coverage.test.ts`) verifying every mutating route checks authorization.

## Used by

{% used-by targets=["guide:CONS/console-access-control"] %}
- Console server layouts, pages, and API route handlers (`apps/console/src/lib/auth/guards.ts`, `route-guard.ts`, `route-permissions.ts`).
- Organization-tier products (such as 876 Invoice) sharing `@876/core/access` catalogs and resolvers.
{% /used-by %}

## Implementation and decisions

{% source path="apps/console/prisma/schema/user.prisma" symbol="Member" role="owner" /%}
{% source path="apps/console/src/lib/auth/access-context.ts" symbol="resolveAccessContext" role="owner" /%}
{% source path="apps/console/src/lib/auth/guards.ts" symbol="findConsoleAccess" role="enforcer" /%}
{% source path="apps/console/src/lib/auth/guard-coverage.test.ts" role="test" /%}
{% source path="packages/core/src/access/index.ts" symbol="resolveEffectivePermissions" role="owner" /%}
{% decision id="ADR-013" summary="Console Access Control and the Platform RBAC Pattern" status="accepted" /%}
