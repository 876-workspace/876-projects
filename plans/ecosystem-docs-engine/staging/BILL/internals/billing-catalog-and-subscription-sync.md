---
title: Commercial catalog and subscription outbox sync
summary: Core-driven transactional outbox projecting products, plans, add-ons, prices, and organization subscriptions into the platform Billing tenant.
layer: internals
kind: architecture
sources:
  - apps/api/src/workers/commercial-sync.ts
  - apps/api/src/workers/commercial-sync.repository.ts
  - apps/api/src/modules/billing/billing.routes.ts
  - apps/api/vercel.json
  - apps/console/src/app/api/finance/reconcile/route.ts
  - apps/console/src/lib/billing/__tests__/no-mirror.test.ts
  - apps/billing-api/src/modules/catalog/index.ts
replaces:
  - /root/projects/876/docs/billing-catalog-sync.md
---

# Commercial catalog and subscription outbox sync

Core Identity owns canonical products, plans, add-ons, prices, and organization app subscriptions. Commercial synchronization projects those records asynchronously into the platform Billing tenant through Core's durable commercial-sync outbox (`apps/api/src/workers/commercial-sync.ts`) rather than synchronous Console mirroring.

{% callout type="note" title="Synchronous Console mirror retired" %}
Synchronous Console mirroring (`apps/console/src/lib/billing/mirror.ts` and `x-876-billing-sync` response headers) is retired and guarded against reintroduction by `apps/console/src/lib/billing/__tests__/no-mirror.test.ts`. Core mutations enqueue durable commercial-sync outbox rows transactionally, and Console triggers full reconciliation through Core.
{% /callout %}

## Entity mapping and idempotency keys

`deliverCommercialAggregate` in `apps/api/src/workers/commercial-sync.ts` calls Billing's operator endpoints (`createBillingOperatorClient` with `getCoreServiceCredential()`, scope `billing.platform.manage`):

| Core entity | Billing entity | Link / idempotency key |
| --- | --- | --- |
| App | `Product` (`POST /api/v1/admin/products/ensure`) | `sourceAppId` + app `slug` |
| Product (`kind: 'plan'`) | `Plan` (`POST /api/v1/admin/plans/ensure`) | `entitlementReferenceId` = Core `product.id`; `code` = Core `product.slug` |
| Product (`kind: 'addon'`) | `Addon` (`POST /api/v1/admin/addons/ensure`) | `entitlementReferenceId` = Core `product.id`; `code` = Core `product.slug` |
| Price | `Price` (`POST /api/v1/admin/prices/ensure`) | `entitlementReferenceId` = Core `price.id` (`planId` or `addonId`) |
| Organization | `Customer` (`POST /api/v1/admin/customers/ensure`) | `organizationId` (`CORE_ORGANIZATION` / `BUSINESS`) |
| Subscription | `Subscription` (`POST /api/v1/admin/subscriptions/ensure`) | `externalReference` = Core `subscription.id`; `sourceAppId` = Core `appId` |
| Subscription item | `SubscriptionItem` | `priceEntitlementReferenceId` = Core `priceId` + `quantity` |

### Status and cadence mapping

| Core subscription status | Billing `SubscriptionStatus` |
| --- | --- |
| `active` | `ACTIVE` |
| `trialing` | `TRIALING` |
| `canceled` | `CANCELED` |
| `paused`, `blocked` | `PAUSED` |
| `incomplete`, `incomplete_expired` | `DRAFT` |
| `past_due` | Status field omitted on projection (financial status flows back from Billing via `/billing/core-status/cron`) |

- **Cadence:** Core `recurring.interval` (`day | week | month | year`, defaulting to `month` for `type === 'recurring'`) maps to `DAY | WEEK | MONTH | YEAR` with `intervalCount` (default `1`).
- **Exact integer pricing guard:** Prices with unsupported cadence, `unitAmount === null`, or `unitAmountDecimal !== null` throw an error without rounding so fractional pricing is never silently truncated.
- **Dependency ordering:** Projecting a subscription aggregate ensures every referenced product/plan/addon/price and the organization's `CORE_ORGANIZATION` customer before upserting the Billing subscription.

## Dispatch, reconciliation, and cron schedule

| Endpoint | Service & Auth | Purpose |
| --- | --- | --- |
| `POST /billing/commercial-sync/dispatch` | Core (`admin`) | Claims up to 50 due outbox rows (`dispatchCommercialSyncOnce`) and delivers to Billing. |
| `GET /billing/commercial-sync/cron` | Core (`scheduler` / `CRON_SECRET`) | Scheduled drain in `apps/api/vercel.json` at `0 4 * * *` (04:00 UTC daily). |
| `POST /billing/commercial-sync/reconcile` | Core (`admin`) | Enqueues missing/stale commercial aggregates into the outbox. |
| `GET /billing/commercial-sync/failures` | Core (`admin`) | Inspects failed commercial-sync outbox entries for operator triage. |
| `GET /billing/core-status/cron` | Core (`scheduler` / `CRON_SECRET`) | Reverse direction: reconciles committed Billing financial statuses back to Core (`0 4 * * *`). |
| `POST /api/finance/reconcile` | Console (`console:organizations`) | Invokes `platform.commercialSync.reconcile()` and returns `{ object: 'commercial_sync_reconcile', reconciled }`. |

## Used by

{% used-by targets=["overview:BILL/876-billing-overview", "workflow:BILL/billing-lifecycle-trials-and-accounts"] %}
- Console product, plan, add-on, price, and subscription administration (`apps/console`).
- Core commercial-sync and core-status workers (`apps/api/src/workers/`).
{% /used-by %}

## Implementation and decisions

{% source path="apps/api/src/workers/commercial-sync.ts" symbol="deliverCommercialAggregate" role="owner" /%}
{% source path="apps/api/src/workers/commercial-sync.ts" symbol="dispatchCommercialSyncOnce" role="owner" /%}
{% source path="apps/api/src/modules/billing/billing.routes.ts" symbol="createBillingRouter" role="owner" /%}
{% source path="apps/api/vercel.json" role="owner" /%}
{% source path="apps/console/src/app/api/finance/reconcile/route.ts" symbol="POST" role="caller" /%}
{% source path="apps/console/src/lib/billing/__tests__/no-mirror.test.ts" role="test" /%}
{% decision id="ADR-032" summary="Replace synchronous Console mirror with transactional Core commercial-sync outbox" status="accepted" /%}
