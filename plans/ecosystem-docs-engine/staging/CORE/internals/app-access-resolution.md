---
title: App access resolution, guard precedence, and role invariants
summary: Fail-closed algorithm combining subscriptions, direct assignments, IAM group roles, grants/denies, and runtime module bootstrap in Core.
layer: internals
kind: permissions
sources:
  - apps/api/src/modules/app-access/app-access.service.ts
  - apps/api/src/modules/app-access/app-access.routes.ts
  - apps/api/src/modules/app-access/app-access-role-templates.service.ts
  - apps/api/src/modules/app-access/app-access-role-mutations.service.ts
  - apps/api/prisma/schema/app-assignment.prisma
  - apps/api/prisma/schema/app-role.prisma
  - apps/api/prisma/schema/app-permission.prisma
replaces:
  - /root/projects/876/docs/architecture/012-app-access-profiles.md
---

# App access resolution, guard precedence, and role invariants

Core `apps/api` stores app permissions (`app_permissions`), platform and organization-scoped roles (`app_roles`), per-member profiles (`app_assignments`), and IAM group assignments (`org_group_app_assignments`).

## Effective-permission resolution algorithm

`resolveMemberAppPermissions` and `resolveEffectiveAppPermissions` (`apps/api/src/modules/app-access/app-access.service.ts`) execute in strict fail-closed order:

1. **Active organization membership:** Confirm `membership.status === 'active'`. Otherwise return `{ membershipActive: false, permissions: [] }`.
2. **Organization entitlement:** Confirm the organization holds an `active` or `trialing` subscription for the app. All other subscription states fail closed (`entitled: false`, `assigned: false`, `permissions: []`).
3. **Assignment and group roles:** Inspect direct `app_assignments` (`status === 'active'`, `deletedAt === null`, `revokedAt === null`) and resolve active IAM group roles via `resolveGroupRolesForProfile` (`org_group_members` + `org_group_app_assignments`).
4. **Role base union:** Collect `app_role.permissions` from the direct role (if assigned) and any active IAM group roles. A missing direct role contributes zero permissions (never wildcard).
5. **Grants:** Union `permission_grants` from the member's assignment.
6. **Denies:** Subtract `permission_denies`. Explicit denies win over direct roles, IAM group roles, and explicit grants.
7. **Catalog intersection:** Filter against live `app_permissions` rows for the app; deduplicate and sort.

## Guard precedence

Every app-access administration or runtime check evaluates in fixed order; no later check may widen access denied earlier:

1. **Transport credential tier** (`admin` or `session`).
2. **Organization membership** (active membership for session reads, unless internal principal).
3. **Organization permission** (`apps:assign` for session writes; `roles:manage` does not authorize app-role administration).
4. **Organization entitlement** (active or trialing app subscription required to assign a member).
5. **Target membership** (target account must be an active member of the organization).
6. **App assignability** (`876-enterprise` rejects app roles and app membership profiles).
7. **App-role ownership & lifecycle** (selected role must be live and belong to the same `(organization_id, app_id)`).
8. **In-app authorization** (product routes check computed effective permissions).

## Role template and mutation invariants

{% rule id="core-app-role-invariants" name="App role template and lifecycle invariants" status="specified" %}
Platform templates have `organization_id = NULL` and materialize idempotently per `(app_id, organization_id, key)`. Each `(app_id, organization_id)` has one default role; system copies are read-only in organizations, roles with live assignments cannot be deleted, and role deletion is soft.
{% source path="apps/api/src/modules/app-access/app-access-role-mutations.service.ts" role="enforcer" /%}
{% source path="apps/api/src/modules/app-access/app-access-role-templates.service.ts" role="owner" /%}
{% decision id="ADR-012" status="accepted" /%}
{% /rule %}

- Materialized template copies record `template_key`, and seed or re-provision syncs only canonical `permissions` on system copies without altering custom roles.

- Permission-catalog deletion fails while any live role references the key.
- Revoking an app membership (`DELETE`) soft-deletes and marks it revoked; reassigning the same member reactivates the unique row rather than creating a duplicate.
- Legacy `/organizations/:org_id/app-assignments` endpoints remain compatible (`object: 'app_assignment'`), while `/organizations/:org_id/app-memberships` is the canonical rich profile surface (`object: 'app_membership'`).

## Runtime self-read payload (`retrieveMyAppRuntimeMembership`)

Product apps bootstrap access from the acting member's self read (`/organizations/:org_id/apps/:app_id/members/me`), which enriches the `AppMembership` payload with:

- `effective_permissions`
- `active_addons` (active add-on product slugs)
- `sold_modules` (all persisted `application_modules` keys, including archived rows)
- `module_flags` (`Record<moduleKey, featureSlug>`)
- `entitled_modules` (empty array when `entitled === false`; otherwise active plan + add-on granted module keys)

## Used by

{% used-by targets=["guide:CORE/app-access-profiles", "architecture:CORE/module-runtime-access"] %}
- Product application request bootstraps (`apps/invoice`, `apps/console`, hosted Projects).
- Core Data Protection reveal authorization (`resolveMemberAppPermissions` in `identifications.service.ts`).
{% /used-by %}

## Implementation and decisions

{% source path="apps/api/src/modules/app-access/app-access.service.ts" symbol="resolveMemberAppPermissions" role="enforcer" /%}
{% source path="apps/api/src/modules/app-access/app-access.service.ts" symbol="retrieveMyAppRuntimeMembership" role="owner" /%}
{% source path="apps/api/src/modules/app-access/app-access-role-templates.service.ts" role="owner" /%}
{% source path="apps/api/src/modules/app-access/app-access-role-mutations.service.ts" role="enforcer" /%}
{% decision id="ADR-012" summary="App access profiles" status="accepted" /%}
{% decision id="ADR-026" summary="Module-aware application runtime access" status="accepted" /%}
{% decision id="ADR-032" summary="Console-managed modules and add-ons" status="accepted" /%}
