---
title: Platform app billing statistics and MRR normalization
summary: Operator financial rollups per sourceAppId, plan subscriber summaries, MRR normalization math, and single-currency caveats in 876 Billing.
layer: internals
kind: architecture
sources:
  - apps/billing-api/src/modules/finance-connections/finance-connections.routes.ts
  - apps/billing-api/src/modules/finance-connections/finance-connections.service.ts
  - apps/billing-api/src/modules/finance-connections/finance-connections.schemas.ts
  - packages/billing/src/admin/resources/stats.ts
  - packages/billing/src/admin/client.ts
replaces:
  - /root/projects/876/docs/billing-stats.md
---

# Platform app billing statistics and MRR normalization

Operator financial rollups aggregate commercial subscriptions and invoices on Billing's platform tenant (`BILLING_PLATFORM_TENANT_SLUG`, default `efesto`) grouped by `sourceAppId`. Console displays these rollups on app detail and plan subscriber pages via `@876/billing/admin`.

## Endpoints and authentication

Mounted in `apps/billing-api/src/modules/finance-connections/finance-connections.routes.ts` behind `security: { kind: 'admin' }` (Core-issued scoped service token with `billing.platform.manage`; static `x-internal-key` headers are not accepted):

| Method & Path | Response | Notes |
| --- | --- | --- |
| `GET /api/v1/admin/stats/apps` | `{ object: 'list', data: AppBillingStats[] }` | Sorted lexicographically by `sourceAppId`. |
| `GET /api/v1/admin/stats/apps/:sourceAppId` | `AppBillingStatsDetail` (includes `plans: PlanBillingStats[]`) | Returns `404 billing/app-not-found` if neither attributed subscriptions nor a Billing product exist for `sourceAppId`; `503 billing/platform-tenant-not-found` if the platform tenant slug is missing. |

## Payload shapes

### `AppBillingStats`

{% attribute name="object" type="string" required=true %}
Literal `'app_billing_stats'`.
{% /attribute %}

{% attribute name="sourceAppId" type="string" required=true %}
Core application ID attributing the subscriptions.
{% /attribute %}

{% attribute name="activeSubscriptions" type="number" required=true %}
Count of attributed subscriptions in `ACTIVE` status.
{% /attribute %}

{% attribute name="trialingSubscriptions" type="number" required=true %}
Count of attributed subscriptions in `TRIALING` status.
{% /attribute %}

{% attribute name="canceledSubscriptions" type="number" required=true %}
Count of attributed subscriptions in `CANCELED` status.
{% /attribute %}

{% attribute name="customerCount" type="number" required=true %}
Count of distinct `customerId` values across attributed subscriptions.
{% /attribute %}

{% attribute name="monthlyRecurringRevenue" type="string" required=true %}
Normalized monthly recurring revenue in integer minor units serialized as a decimal string.
{% /attribute %}

{% attribute name="currency" type="string" required=true %}
Platform tenant default currency (`tenant.defaultCurrency`).
{% /attribute %}

{% attribute name="invoicedTotal" type="string" required=true %}
Sum of finalized (non-`DRAFT`, non-`VOID`) invoice totals in minor units.
{% /attribute %}

{% attribute name="paidTotal" type="string" required=true %}
Portion of `invoicedTotal` already paid (`invoicedTotal - outstandingTotal`).
{% /attribute %}

{% attribute name="outstandingTotal" type="string" required=true %}
Open accounts receivable (`sum(invoice.amountDue)`) for this app.
{% /attribute %}

`AppBillingStatsDetail` extends `AppBillingStats` with `plans: PlanBillingStats[]`, where each plan exposes `planId`, `code`, `name`, `entitlementReferenceId` (Core product ID when known), `activeSubscriptions`, `trialingSubscriptions`, `monthlyRecurringRevenue`, and up to 50 recent `subscribers` (`PlanSubscriberSummary`).

## MRR normalization formula

`calculateMonthlyRecurringRevenue` (`finance-connections.service.ts`) includes only `ACTIVE` and `TRIALING` subscriptions (`isRecurringSubscription`) and `priceType === 'RECURRING'` items attached to a plan:

1. Compute line amount in minor units: `amount = (unitAmount ?? price.unitAmount) * quantity`.
2. Annualize by billing interval:
   - `DAY`: `amount * 365 / intervalCount`
   - `WEEK`: `amount * 52 / intervalCount`
   - `MONTH`: `amount * 12 / intervalCount`
   - `YEAR`: `amount / intervalCount`
3. Divide total annualized revenue by `12n` using `bigint` arithmetic and stringify.

{% callout type="caution" title="Single-currency caveat" %}
All totals and MRR figures are reported in `tenant.defaultCurrency` without FX conversion. Mixed-currency subscription items are summed raw in minor units until multi-currency FX reporting is introduced.
{% /callout %}

## Admin SDK and Console usage

- `@876/billing/admin` (`packages/billing/src/admin/resources/stats.ts`) exposes `$billing.stats.apps.list()` and `$billing.stats.apps.retrieve(sourceAppId)` on `createBillingOperatorClient`.
- Console app detail (`apps/console/src/app/(app)/apps/[slug]/_data.ts`) catches upstream failures, logs `[console.billing.stats]`, and falls back to zeros when Billing is unreachable.
- Console plan subscribers (`apps/console/src/app/(app)/apps/[slug]/plans/[planSlug]/subscribers/page.tsx`) matches Core products via `plan.entitlementReferenceId === product.id` and renders up to 50 subscribers (grouped by each subscription's first item plan).

## Used by

{% used-by targets=["overview:BILL/876-billing-overview", "architecture:BILL/billing-catalog-and-subscription-sync"] %}
- Console app detail metrics and plan subscriber tables (`apps/console`).
{% /used-by %}

## Implementation and decisions

{% source path="apps/billing-api/src/modules/finance-connections/finance-connections.routes.ts" role="owner" /%}
{% source path="apps/billing-api/src/modules/finance-connections/finance-connections.service.ts" symbol="platformAppStats" role="owner" /%}
{% source path="apps/billing-api/src/modules/finance-connections/finance-connections.schemas.ts" role="owner" /%}
{% source path="packages/billing/src/admin/resources/stats.ts" role="caller" /%}
{% source path="packages/billing/src/admin/client.ts" symbol="createBillingOperatorClient" role="caller" /%}
