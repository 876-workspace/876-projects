---
title: Module-aware runtime access and AccessContext
summary: Separate modules, permissions, features, addons, and experiments slots on AccessContext, navigation requirements, and Projects Cloud module catalogs.
layer: internals
kind: architecture
sources:
  - packages/core/src/access/context.ts
  - packages/core/src/access/module-decision.ts
  - packages/core/src/access/index.ts
  - packages/projects-hosted/src/modules.ts
  - packages/projects-hosted/src/cloud-modules.ts
  - apps/api/src/modules/app-access/app-access.service.ts
  - apps/api/scripts/reconcile-projects-modules.ts
replaces:
  - /root/projects/876/docs/architecture/026-module-runtime-access.md
---

# Module-aware runtime access and AccessContext

Every product app evaluates runtime access through the shared `AccessContext` structure in `@876/core/access` (`packages/core/src/access/context.ts`), keeping application modules, user permissions, feature rollouts, add-ons, and experiments strictly separate.

## AccessContext contract

```ts
export interface AccessContext {
  subject: { userId: string; accountType?: string | null }
  modules?: readonly string[]
  permissions: readonly string[]
  features: readonly string[]
  addons: readonly string[]
  experiments: Readonly<Record<string, string>>
}
```

Helper predicates in `packages/core/src/access/context.ts` are defensive and fail closed (returning `false` or `null` on invalid inputs):

- `hasModule(context, module)` — checks organization module availability for the current request (`modules` is never inferred from permission prefixes).
- `can(context, permission)` — checks the user's catalog-intersected effective permissions.
- `hasFeature(context, feature)` — checks PostHog rollout flags (flags only subtract access).
- `hasAddon(context, addon)` — checks active add-on product slugs returned by Core (`active_addons`).
- `variantOf(context, experiment)` — returns an experiment variant for presentation only; never consulted by authorization checks.

## Four-part runtime gate

When a capability is module-backed and permission-gated, runtime enforcement requires all four conditions:

1. **App entitlement** (`active` or `trialing` subscription).
2. **Effective module availability** evaluated via `decideModuleAccess({ key, toggle, sold, entitled, flag })` (`packages/core/src/access/module-decision.ts`).
3. **Effective user permission** (`can(context, permission)`).
4. **Rollout feature flag** when linked (`hasFeature(context, feature)`).

Product apps obtain `effective_permissions`, `entitled_modules`, `sold_modules`, `module_flags`, and `active_addons` in one session-scoped bootstrap call (`retrieveMyAppRuntimeMembership`) without calling admin module endpoints.

## Declarative navigation requirements

Navigation definitions declare optional gates in `requires`:

- `module?: string`
- `permission?: string`
- `feature?: string`
- `anyPermission?: readonly string[]`

All specified clauses are ANDed (`anyPermission` is ORed internally). If `context.modules` is missing, any module-gated entry fails closed. Navigation filtering is UX only; pages, route handlers, and backend API proxies repeat the same checks.

## System role permission synchronization

Because product permission catalogs grow over time, Core's app-access seed and repeated entitlement provisioning update **only** the `permissions` array on live organization copies of system roles where `is_system = true`, `template_key` matches the canonical platform template, `(app_id, key)` matches, and `deleted_at IS NULL`. Custom roles, names, descriptions, positions, and default-role selections are never overwritten.

## Application module ownership

- **Retained monorepo apps (Invoice, Billing):** Declare modules directly in their product packages (`packages/invoice/src/modules.ts`, `packages/billing/src/modules.ts`).
- **Projects Cloud (`@876/projects-hosted/modules`):** Merges Community manifest modules with Cloud-only modules (`packages/projects-hosted/src/cloud-modules.ts`: Time Tracking, Project Finance, Client Portal, Customers, Delivery Library), requiring an explicit commercial decision (`sold` under a stable key or `bundled`) for every capability (Goals maps to `milestones`; Teams is bundled; Agents and Runs sit under `delivery`). Compare Core's persisted rows against the catalog read-only with `pnpm --filter @876/api modules:reconcile-projects` (`apps/api/scripts/reconcile-projects-modules.ts`).
- **Frozen apps (Couriers, Shop, HR, Events):** Retain historical declarations in `@876/core/modules` without commercial activation. Console displays unmaterialized registry entries as read-only **Declared capabilities** that cannot be attached to plans.

## Used by

{% used-by targets=["guide:CONS/console-managed-modules-and-addons", "business-rule:CONS/commercial-outbox-and-module-decisions", "permissions:CORE/app-access-resolution"] %}
- 876 Invoice navigation, layouts, and `resource-proxy.ts`.
- 876 Console operator navigation and commercial module packaging views.
- Projects Cloud module reconciliation and hosted entitlement checks.
{% /used-by %}

## Implementation and decisions

{% source path="packages/core/src/access/context.ts" symbol="AccessContext" role="owner" /%}
{% source path="packages/core/src/access/module-decision.ts" symbol="decideModuleAccess" role="enforcer" /%}
{% source path="apps/api/src/modules/app-access/app-access.service.ts" symbol="retrieveMyAppRuntimeMembership" role="owner" /%}
{% source path="packages/projects-hosted/src/modules.ts" role="owner" /%}
{% source path="packages/projects-hosted/src/cloud-modules.ts" role="owner" /%}
{% source path="apps/api/scripts/reconcile-projects-modules.ts" role="owner" /%}
{% decision id="ADR-026" summary="Module-aware application runtime access" status="accepted" /%}
{% decision id="ADR-032" summary="Extends runtime module access with add-ons and decideModuleAccess" status="accepted" /%}
