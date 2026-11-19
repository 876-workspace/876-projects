---
title: How app access profiles work
summary: Per-application roles, IAM group roles, permission grants and denies, and fail-closed effective-permission resolution in Core.
layer: guides
kind: concept
sources:
  - apps/api/src/modules/app-access/app-access.service.ts
  - apps/api/src/modules/app-access/app-access.routes.ts
  - packages/core/src/access/index.ts
  - packages/core/src/access/catalogs.ts
replaces:
  - /root/projects/876/docs/architecture/012-app-access-profiles.md
---

# How app access profiles work

Every person has one global 876 Account across every product, one Organization Membership per workspace they belong to, and an **app access profile** for each product application they are assigned to inside that organization.

## Definition

Core Identity owns application authorization centrally so Console and 876 Enterprise can manage roles across products without knowing each product's internal database schema:

| Term | Meaning |
| --- | --- |
| **App permission** | One permanent `<module>.<action>` capability key declared by a product app (matching `^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$`). |
| **App role** | A named permission bundle scoped to one app and organization. |
| **Role template** | A platform-level role template copied idempotently into organizations when an app is provisioned. System copies are read-only in organizations and stay synced with canonical catalog permissions. |
| **App membership profile** | A member's per-app assignment carrying their role, explicit permission grants and denies, title, attributes, and lifecycle status. |
| **IAM group app assignment** | An app role attached to an Enterprise IAM group; every member of that group inherits the group's role permissions for that app. |
| **Effective permissions** | The sorted, deduplicated set computed from direct role plus IAM group roles plus explicit grants, minus explicit denies, intersected with the app's live permission catalog. |

876 Enterprise itself is intentionally excluded from app-role gating: every active organization member can open Enterprise, and their organization role governs what they may do there.

## Invariants

- **Entitlement always comes first:** An organization must hold an `active` or `trialing` subscription for the app. An app assignment never creates or widens an entitlement.
- **Explicit denies always win:** Explicit per-member permission denies remove a capability even if it is granted by a direct app role, an IAM group role, or an explicit permission grant.
- **Fail closed and never throw:** Missing roles, inactive memberships, revoked assignments, malformed stored arrays, or stale permission keys never grant wildcard access and never raise authorization-time errors; they resolve safely to empty or reduced permission sets.
- **Catalog intersection removes stale keys:** Only keys present in the app's registered permission catalog survive resolution.
- **Planes never mix:** Organization governance permissions (such as `apps:assign`) never merge into product-app permissions.
- **Exact vocabulary:** An app role is never called a feature, an app permission is never called a feature flag, and an entitlement is never called a role.

## Relationships

| Layer | Question answered |
| --- | --- |
| Organization Subscription | May this organization open the product app at all? |
| Organization Membership | Does this 876 Account belong to the organization? |
| App Membership Profile + IAM Groups | Which role, overrides, and effective permissions does this member hold inside the product? |
| Module Entitlement & Rollout Flags | Which product modules and rollout features are active for this organization right now? |

## Examples

### Adopting app access in a product app

1. Declare stable `<module>.<action>` keys in the app's permission catalog and register them with Core.
2. Define least-privileged default and system role templates in the provisioning manifest (never for `876-enterprise`).
3. Provision the organization's app entitlement so role templates materialize into the organization idempotently.
4. Assign members via organization app memberships or Enterprise IAM groups.
5. In the product app, read the signed-in member's runtime app-membership profile once per request, cache it on primitive keys, and verify the required permission against the access context before executing mutations.

{% under-the-hood title="Under the hood" targetEntity="module:apps/api/app-access" %}
Core implements effective-permission resolution (combining direct `app_assignments`, `app_roles`, `org_group_app_assignments`, grants, denies, and catalog intersection) in `apps/api/src/modules/app-access/app-access.service.ts` and exposes the `/organizations/:org_id/app-memberships` and `/organizations/:org_id/apps/:app_id/members/me` routes.

{% source path="apps/api/src/modules/app-access/app-access.service.ts" symbol="resolveMemberAppPermissions" role="enforcer" /%}
{% source path="apps/api/src/modules/app-access/app-access.service.ts" symbol="retrieveMyAppRuntimeMembership" role="owner" /%}
{% source path="apps/api/src/modules/app-access/app-access.routes.ts" role="owner" /%}
{% decision id="ADR-012" summary="Platform-wide app access profiles and effective-permission resolution" status="accepted" /%}
{% /under-the-hood %}
