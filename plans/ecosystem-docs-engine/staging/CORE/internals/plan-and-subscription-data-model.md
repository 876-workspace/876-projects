---
title: Plan, price, and subscription data model in Core
summary: Core control-plane Prisma entities for plans, add-ons, prices, plan modules, and multi-item organization subscriptions synced to Billing.
layer: internals
kind: data-model
sources:
  - apps/api/prisma/schema/product.prisma
  - apps/api/prisma/schema/price.prisma
  - apps/api/prisma/schema/subscription.prisma
  - apps/api/prisma/schema/subscription-item.prisma
  - apps/api/prisma/schema/plan-module.prisma
  - apps/api/prisma/schema/plan-addon.prisma
  - apps/api/src/modules/products/products.routes.ts
  - apps/api/src/modules/billing/billing.routes.ts
replaces:
  - /root/projects/876/docs/plan-and-subscription-model.md
---

# Plan, price, and subscription data model in Core

Core (`apps/api`) is the control-plane source of truth for **entitlements** (which apps, plans, add-ons, and application modules an organization may access). Billing (`apps/billing-api`) owns **money** (invoicing, collections, payment methods, and accounting ledgers). Mutations in Core replicate to Billing through the transactional `commercial_sync_outbox`; no vendor-specific `stripe_*` columns exist in the Core Prisma schema.

## The Product entity

{% entity name="Product" entityKey="data-model:apps/api/Product" kind="data-model" owner="apps/api" %}
Data-driven catalog entry representing either an entitlement plan (`kind = "plan"`) or an attachable add-on (`kind = "addon"`). Products are soft-archived (`status = "archived"`, `active = false`, `archivedAt`) rather than hard-deleted.

{% attribute name="id" type="string" required=true %}
Primary key (`prod_*`).
{% /attribute %}

{% attribute name="slug" type="string" required=true %}
Globally unique product slug (for example `876-enterprise`, `876-invoice-free`).
{% /attribute %}

{% attribute name="name" type="string" required=true %}
Display name of the plan or add-on.
{% /attribute %}

{% attribute name="kind" type="enum" required=true default="plan" %}
Catalog classification.

  {% enum-value value="plan" default=true %}Base application entitlement plan.{% /enum-value %}
  {% enum-value value="addon" %}Per-app commercial add-on attaching as an additional subscription item.{% /enum-value %}
{% /attribute %}

{% attribute name="appId" type="string" nullable=true %}
Owning platform app (`apps.id`). Null indicates a platform-wide product.
{% /attribute %}

{% attribute name="isDefault" type="boolean" required=true default=false %}
Marks the single default plan per `appId` (enforced by partial unique index `uq_products_app_id_default` where `is_default = true`). Add-ons cannot be defaults.
{% /attribute %}

{% attribute name="status" type="string" required=true default="active" %}
Lifecycle state (`active` or `archived`).
{% /attribute %}

{% attribute name="active" type="boolean" required=true default=true secondary=true %}
Boolean active mirror alongside `archivedAt`.
{% /attribute %}

{% attribute name="taxCodeId" type="string" nullable=true secondary=true %}
Optional foreign key to `tax_codes.id`.
{% /attribute %}

{% attribute name="lookupKey" type="string" nullable=true secondary=true %}
Optional unique external lookup key.
{% /attribute %}

{% source path="apps/api/prisma/schema/product.prisma" symbol="Product" role="owner" /%}
{% /entity %}

## The Price entity

{% entity name="Price" entityKey="data-model:apps/api/Price" kind="data-model" owner="apps/api" %}
Commercial price point attached to one `Product`. Subscriptions attach to `Price` records via `SubscriptionItem`, never directly to a `Product`.

{% attribute name="id" type="string" required=true %}
Primary key (`price_*`).
{% /attribute %}

{% attribute name="productId" type="string" required=true %}
Foreign key to `products.id`.
{% /attribute %}

{% attribute name="unitAmount" type="BigInt" nullable=true %}
Amount in smallest currency unit (cents), or null for tiered/decimal pricing (`unitAmountDecimal`).
{% /attribute %}

{% attribute name="currency" type="string" required=true default="jmd" %}
Three-letter lowercase ISO 4217 currency code (defaults to `jmd`).
{% /attribute %}

{% attribute name="type" type="string" required=true default="recurring" %}
Pricing type (`recurring` or `one_time`).
{% /attribute %}

{% attribute name="recurring" type="Json" nullable=true %}
JSON recurring cadence object (`interval`, `interval_count`, etc.) replacing legacy separate interval columns.
{% /attribute %}

{% attribute name="billingScheme" type="string" required=true default="per_unit" secondary=true %}
Pricing scheme (`per_unit` or `tiered`, paired with `tiersMode` and `tiers` JSON).
{% /attribute %}

{% attribute name="trialPeriodDays" type="number" nullable=true secondary=true %}
Default free trial duration in days.
{% /attribute %}

{% attribute name="status" type="string" required=true default="active" %}
`active` or `archived` (`SubscriptionItem.priceId` restricts hard deletes).
{% /attribute %}

{% source path="apps/api/prisma/schema/price.prisma" symbol="Price" role="owner" /%}
{% /entity %}

## The Subscription entity

{% entity name="Subscription" entityKey="data-model:apps/api/Subscription" kind="data-model" owner="apps/api" %}
Links one `Organization` to one `App` and holds one or more `SubscriptionItem` rows (base plan item plus any attached add-on items).

{% attribute name="id" type="string" required=true %}
Primary key (`sub_*`).
{% /attribute %}

{% attribute name="organizationId" type="string" required=true %}
Subscribing organization (`organizations.id`).
{% /attribute %}

{% attribute name="appId" type="string" required=true %}
Subscribed platform app (`apps.id`).
{% /attribute %}

{% attribute name="status" type="enum" required=true default="active" %}
Entitlement lifecycle state. Only `active` and `trialing` confer app access in fail-closed checks.

  {% enum-value value="incomplete" %}Awaiting initial payment confirmation.{% /enum-value %}
  {% enum-value value="incomplete_expired" %}Initial payment confirmation timed out.{% /enum-value %}
  {% enum-value value="trialing" %}Free trial in progress (entitled).{% /enum-value %}
  {% enum-value value="active" default=true %}Live and in good standing (entitled).{% /enum-value %}
  {% enum-value value="past_due" %}Payment failed; grace window.{% /enum-value %}
  {% enum-value value="canceled" %}Terminated (immediately or at period end via `cancelAtPeriodEnd`).{% /enum-value %}
  {% enum-value value="unpaid" %}Unrecovered after grace window.{% /enum-value %}
  {% enum-value value="paused" %}Temporarily suspended.{% /enum-value %}
  {% enum-value value="blocked" %}Administrative block; cannot be cleared automatically by Billing paid-state reconciliation.{% /enum-value %}
{% /attribute %}

{% attribute name="billingAccountId" type="string" nullable=true secondary=true %}
Optional link to `billing_accounts.id`.
{% /attribute %}

{% attribute name="billingStatusObservedAt" type="BigInt" nullable=true secondary=true %}
Timestamp of last committed financial status reconciliation from Billing API (`providerStatus`, `statusReason`).
{% /attribute %}

{% attribute name="financeLifecycleVersion" type="number" required=true secondary=true %}
Monotonic version counter coordinating Finance workspace lifecycle sync.
{% /attribute %}

{% attribute name="currentPeriodStart" type="BigInt" nullable=true secondary=true %}
Current billing period start (Unix seconds).
{% /attribute %}

{% attribute name="currentPeriodEnd" type="BigInt" nullable=true secondary=true %}
Current billing period end (Unix seconds).
{% /attribute %}

{% source path="apps/api/prisma/schema/subscription.prisma" symbol="Subscription" role="owner" /%}
{% /entity %}

## Supporting commercial relations

| Table | Purpose |
| --- | --- |
| `subscription_items` | Line items on a subscription (`subscription_id`, `price_id`, `quantity`), holding the base plan price plus any active add-on prices. |
| `plan_modules` | Maps a `Product` (plan or add-on) to the `application_modules` it grants. Core's entitlement query unions all modules across the subscription's active items. |
| `plan_addons` | Declares which `kind = "addon"` products are offered alongside a given base plan (`availableAddons` / `offeredWithPlans`). |
| `features`, `org_features`, `user_features` | Rollout flags synced with PostHog (`consumer`, `enterprise`, or `global` scope) — strictly operational rollout gates, separate from commercial plan entitlements. |

## App kinds and auto-provisioning

| `app_kind` | Billable | Examples |
| --- | --- | --- |
| `product` | Yes | 876 Invoice, 876 Billing, 876 Projects, 876 CRM |
| `platform` | No | 876 Enterprise directory (auto-provisioned to every new org using its default active price) |
| `internal` | No | Internal tooling |
| `external` | No | Third-party OAuth applications |

## Used by

{% used-by targets=["guide:CONS/console-managed-modules-and-addons", "permissions:CORE/app-access-resolution", "guide:CORE/product-entitlements-and-service-workspaces"] %}
- Core app-access entitlement checks (`getOrgAppEntitlement`, `listEntitledModules`, `listActiveAddons`).
- Console catalog management and Billing commercial sync outbox (`commercial_sync_outbox`).
- Organization bootstrap and tenant provisioning (`apps/api/src/services/workspace.ts`).
{% /used-by %}

## Implementation and decisions

{% source path="apps/api/prisma/schema/product.prisma" symbol="Product" role="owner" /%}
{% source path="apps/api/prisma/schema/price.prisma" symbol="Price" role="owner" /%}
{% source path="apps/api/prisma/schema/subscription.prisma" symbol="Subscription" role="owner" /%}
{% source path="apps/api/prisma/schema/subscription-item.prisma" symbol="SubscriptionItem" role="owner" /%}
{% source path="apps/api/prisma/schema/plan-module.prisma" symbol="PlanModule" role="owner" /%}
{% source path="apps/api/prisma/schema/plan-addon.prisma" symbol="PlanAddon" role="owner" /%}
{% source path="apps/api/src/modules/products/products.routes.ts" role="owner" /%}
{% decision id="ADR-032" summary="Multi-item subscriptions with add-ons, plan_modules, and removal of stripe_* columns" status="accepted" /%}
