---
title: Effective module access, outbox sync, and fail-closed proxies
summary: Exact decideModuleAccess evaluation order, commercial_sync_outbox reconciliation crons, and Invoice proxy enforcement codes.
layer: internals
kind: business-rule
sources:
  - packages/core/src/access/module-decision.ts
  - packages/invoice/src/modules.ts
  - packages/billing/src/modules.ts
  - apps/invoice/src/lib/api/resource-manifest.ts
  - apps/invoice/src/lib/api/resource-proxy.ts
  - apps/api/vercel.json
  - apps/billing-api/vercel.json
replaces:
  - /root/projects/876/docs/architecture/032-console-managed-modules-and-add-ons.md
---

# Effective module access, outbox sync, and fail-closed proxies

This page documents the exact module-access rule evaluated across Console and product apps, the Core-to-Billing transactional outbox and reconciliation crons, and the fail-closed API proxy contract.

## Rule

{% rule id="cons-effective-module-access" name="Effective application module access" status="specified" %}
A module is enabled only when all inputs are known, the organization toggle is true, the module is either not commercially sold or is granted by the active plan or add-ons, and any linked feature flag is not false.
{% source path="packages/core/src/access/module-decision.ts" symbol="decideModuleAccess" line=12 role="enforcer" /%}
{% decision id="ADR-032" status="accepted" /%}
{% /rule %}

## When it applies

Evaluated on every navigation build, server layout gate, and proxied API request for retained applications whose modules are declared in `@876/<app>/modules` (`packages/invoice/src/modules.ts`, `packages/billing/src/modules.ts`).

- `sold` contains every module key backed by a Core `application_modules` row (including archived rows, which preserve sale history without granting access).
- `entitled` contains the union of module keys granted by the organization's active/trialing base plan and active add-on subscription items.
- `flag` is `undefined` when the module has no linked feature flag, `true`/`false` when evaluated, or `null` when feature evaluation failed.

## Worked example

Consider an organization using 876 Invoice with `sold = ["invoices", "quotes", "requests"]`, base plan `entitled = ["invoices"]`, and no add-ons:

| Module (`key`) | `toggle` | `sold.includes(key)` | `entitled.includes(key)` | `flag` | Result (`enabled`) | Reason |
| --- | --- | --- | --- | --- | --- | --- |
| `general` | `true` | `false` | `false` | `undefined` | `true` | `available` |
| `invoices` | `true` | `true` | `true` | `undefined` | `true` | `available` |
| `invoices` | `false` | `true` | `true` | `undefined` | `false` | `toggle-disabled` |
| `quotes` | `true` | `true` | `false` | `undefined` | `false` | `not-on-plan` |
| `requests` | `true` | `true` | `true` (via add-on) | `false` | `false` | `flag-disabled` |
| `requests` | `true` | `true` | `true` (via add-on) | `null` | `false` | `unavailable` |

## Cases and outcomes

| Condition | Outcome (`enabled`) | Returned `reason` | HTTP status at Invoice proxy |
| --- | --- | --- | --- |
| Any of `toggle`, `sold`, `entitled`, or `flag` is `null` | `false` | `unavailable` | `503` (`invoice/access-unavailable`) |
| `toggle === false` | `false` | `toggle-disabled` | `403` (`invoice/module-disabled`) |
| `sold.includes(key)` and `!entitled.includes(key)` | `false` | `not-on-plan` | `403` (`invoice/module-disabled`) |
| `flag === false` | `false` | `flag-disabled` | `403` (`invoice/module-disabled`) |
| All checks pass | `true` | `available` | Request proxied to Billing API |

## What the user sees

- **Product member:** Disabled or unentitled modules disappear from the product sidebar; direct API calls receive `403 invoice/module-disabled`, and evaluation outages receive `503 invoice/access-unavailable`.
- **Console operator:** Sees module packaging controls under the app record, add-on subscription items, and commercial outbox reconciliation errors in finance operations.

## What can go wrong

| Failure | Behavior & recovery |
| --- | --- |
| Core product/price/subscription write succeeds while Billing is down | Mutation commits alongside a `commercial_sync_outbox` row in the same transaction. Coalesced delivery retries with exponential backoff and surfaces errors in Console. Concurrent edits during an active lease set a dirty marker so another delivery runs. |
| Billing payment state settles while Core callback fails | Billing reconciles committed financial status back to Core via timestamp-ordered observation (`POST /api/v1/admin/billing/core-status/reconcile`, requiring `billing.platform.manage`); failed callbacks retry from a persisted lease. Paid-state recovery never overrides a manual Core block or cancellation. Configured grace period defaults to `0`. |
| Initial provisioning encounters a plan with no active price | Provisioning fails with HTTP `422` rather than granting an empty subscription. Default plan per app is the oldest active non-add-on plan with an active price. |
| Feature evaluation service fails at request time | `flag` becomes `null`; `decideModuleAccess` fails closed (`unavailable`) and Invoice returns `503 invoice/access-unavailable`. |

## How it's built

### Scheduled reconciliation crons

| Service | Cron path | Schedule (`vercel.json`) | Purpose |
| --- | --- | --- | --- |
| Core (`apps/api`) | `GET /billing/commercial-sync/cron` | `0 4 * * *` (04:00 UTC daily) | Drains leased `commercial_sync_outbox` deliveries to Billing. |
| Core (`apps/api`) | `GET /billing/core-status/cron` | `0 4 * * *` (04:00 UTC daily) | Calls Billing `POST /api/v1/admin/billing/core-status/reconcile` (never runs the invoice sweep). |
| Billing (`apps/billing-api`) | `GET /internal/billing-sweep/cron` | `0 6 * * *` (06:00 UTC daily) | Daily billing invoice and lifecycle sweep. |

{% callout type="note" title="Post-deploy column drop migration" %}
`apps/api/prisma/post-deploy-migrations/20261101090000_drop_legacy_columns_after_deploy` remains staged outside `prisma/migrations/` until all production readers are verified off legacy interval, Stripe, and Flagsmith columns.
{% /callout %}

{% used-by targets=["guide:CONS/console-managed-modules-and-addons"] %}
- 876 Invoice proxy (`apps/invoice/src/lib/api/resource-proxy.ts`, `resource-manifest.ts`) and navigation resolver.
- 876 Console app packaging, plan/add-on management, and commercial sync reconciliation views.
{% /used-by %}

{% source path="packages/core/src/access/module-decision.ts" symbol="decideModuleAccess" role="enforcer" /%}
{% source path="packages/invoice/src/modules.ts" symbol="INVOICE_MODULES" role="owner" /%}
{% source path="packages/billing/src/modules.ts" symbol="SHARED_FINANCE_MODULES" role="owner" /%}
{% source path="apps/invoice/src/lib/api/resource-manifest.ts" symbol="RESOURCE_POLICIES" role="enforcer" /%}
{% source path="apps/invoice/src/lib/api/resource-proxy.ts" symbol="createInvoiceResourceRoute" role="enforcer" /%}
{% source path="apps/api/vercel.json" role="owner" /%}
{% source path="apps/billing-api/vercel.json" role="owner" /%}
{% decision id="ADR-032" summary="Console-managed modules, add-ons, and outbox synchronization" status="accepted" /%}
