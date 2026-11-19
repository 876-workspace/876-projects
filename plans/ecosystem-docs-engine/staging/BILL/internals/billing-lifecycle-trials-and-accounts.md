---
title: How Billing subscriptions and customer accounts work
summary: Subscription states, Zoho/Lago-style trial billing, idempotent billing runs, $0 auto-PAID invoices, append-only customer ledger, AR recomputation, and integration item scoping.
layer: internals
kind: workflow
sources:
  - apps/billing-api/prisma/schema/enums.prisma
  - apps/billing-api/prisma/schema/subscription-billing-run.prisma
  - apps/billing-api/prisma/schema/customer-ledger-entry.prisma
  - apps/billing-api/src/modules/billing-engine/billing-engine.routes.ts
  - apps/billing-api/src/modules/billing-engine/billing-engine.service.ts
  - apps/billing-api/src/modules/subscriptions/repositories/create.ts
  - apps/billing-api/src/modules/subscriptions/repositories/charges.ts
  - apps/billing-api/src/modules/customers/customers-ar.repository.ts
  - apps/billing-api/src/modules/customers/customer-account.service.ts
  - apps/billing-api/src/modules/catalog/catalog.controller.ts
replaces:
  - /root/projects/876/docs/billing-lifecycle-trials-and-accounts.md
---

# How Billing subscriptions and customer accounts work

This page documents the commercial subscription lifecycle, billing-run idempotency, zero-total invoice finalization, append-only customer subledger, AR denormalization, and `sourceAppId` integration item scoping inside `apps/billing-api`. Core entitlement subscriptions remain separate in `apps/api`.

## State diagram and transitions

{% state-machine entity="Subscription" initial="DRAFT" title="Billing commercial subscription lifecycle" %}
{% state id="DRAFT" label="Draft" %}Not yet live; nextBillingAt is null.{% /state %}
{% state id="TRIALING" label="Trialing" %}Free trial with no $0 invoice issued at start; first bill occurs when nextBillingAt becomes due at trial end.{% /state %}
{% state id="ACTIVE" label="Active" %}Live recurring agreement eligible for cycle sweeps.{% /state %}
{% state id="PAUSED" label="Paused" %}Temporarily suspended; skipped by due-subscription sweeps.{% /state %}
{% state id="CANCELED" label="Canceled" %}Terminated commercial subscription.{% /state %}
{% state id="ENDED" label="Ended" terminal=true %}Terminal state after lifecycle completion.{% /state %}
{% transition from="DRAFT" to="TRIALING" event="Start trial" sideEffects="Sets trialEndsAt and naturalBillingAnchor = trialEndsAt; issues no $0 invoice" /%}
{% transition from="DRAFT" to="ACTIVE" event="Activate" /%}
{% transition from="TRIALING" to="ACTIVE" event="First cycle billed at trial end" sideEffects="Creates idempotent SubscriptionBillingRun and first invoice" /%}
{% transition from="ACTIVE" to="PAUSED" event="Pause" /%}
{% transition from="PAUSED" to="ACTIVE" event="Resume" /%}
{% transition from="ACTIVE" to="CANCELED" event="Cancel" /%}
{% transition from="CANCELED" to="ENDED" event="Lifecycle complete" /%}
{% transition from="ENDED" to="ACTIVE" event="Reopen ended subscription" allowed=false %}Ended subscriptions are terminal; create a new subscription instead.{% /transition %}
{% /state-machine %}

## Statuses

| Status | Meaning | Allowed actions |
| --- | --- | --- |
| `DRAFT` | Unactivated subscription (`nextBillingAt` is null). | Start trial, activate, edit, or cancel. |
| `TRIALING` | Active free trial; `trialEndsAt = startAt + max(plan.trialDays) * 86400`; `naturalBillingAnchor` shifts to `trialEndsAt` with no `$0` invoice at start. | Selected by due sweeps when `nextBillingAt <= asOf` to bill first cycle and move to `ACTIVE`; cancel. |
| `ACTIVE` | Live recurring subscription eligible for billing sweeps. | Bill due periods, amend, pause, or cancel. |
| `PAUSED` | Suspended recurring subscription skipped by billing sweeps. | Resume to `ACTIVE` or cancel. |
| `CANCELED` | Terminated commercial agreement. | Reactivate or move to `ENDED`. |
| `ENDED` | Terminal completed state. | Read-only; no reactivation allowed. |

## Changes that are not allowed

- **Reopening `ENDED` subscriptions:** `ENDED` is terminal; start a new subscription instead.
- **Duplicate period billing:** `SubscriptionBillingRun` enforces `UNIQUE (subscriptionId, periodStart, periodEnd)` so re-running a sweep cannot double-bill an already-processed service period.
- **Issuing `$0` trial-start invoices:** Subscriptions entering `TRIALING` never emit a `$0` invoice at start, keeping the customer ledger and AR statements free of zero-value noise.

## Billing runs, customer ledger, and item scoping

### Idempotent billing runs and `$0` auto-PAID rule

| Component | Implementation |
| --- | --- |
| **Idempotency key** | `SubscriptionBillingRun` (`apps/billing-api/prisma/schema/subscription-billing-run.prisma`) enforces a unique constraint on `(subscriptionId, periodStart, periodEnd)`. Re-running a sweep or admin trigger short-circuits already-billed periods. |
| **Admin HTTP trigger** | `POST /api/v1/admin/billing/run` (`billing-engine.routes.ts`, `security: { kind: 'admin' }`) executes a bounded provider-independent sweep returning `{ object: 'billing_engine_run', id, asOf, processed, succeeded, failed, skipped, hasMore, invoiceIds }`. |
| **Core status reconcile** | `POST /api/v1/admin/billing/core-status/reconcile` delivers committed subscription status changes to Core without billing work. |
| **Scheduled sweep** | Triggered by `apps/billing-api`'s scheduled sweep (`GET /internal/billing-sweep/cron` in `apps/billing-api/vercel.json` and `POST /internal/billing-sweep` at scheduler tier). |

{% rule id="bill-zero-total-auto-paid" name="Zero-total invoices finalize immediately as PAID" status="specified" %}
When a subscription billing run or charge computes `totalAmount === 0n`, Billing sets `status = 'PAID'` and `paidAt = asOf` immediately without opening an unpaid receivable. Non-zero totals enter `DRAFT` or `OPEN` and post ledger entries normally.
{% source path="apps/billing-api/src/modules/subscriptions/repositories/charges.ts" role="enforcer" /%}
{% /rule %}

### Customer accounts, append-only ledger, and AR recomputation

`CustomerLedgerEntry` (`apps/billing-api/prisma/schema/customer-ledger-entry.prisma`) is an append-only subledger recording integer minor-unit `DEBIT` / `CREDIT` movements per currency with a tenant-unique `idempotencyKey` and optional links to `invoiceId`, `paymentId`, `creditNoteId`, `refundId`, or `subscriptionId`:

| `LedgerEntryType` | Direction | Trigger |
| --- | --- | --- |
| `INVOICE_FINALIZED` | `DEBIT` | Finalized invoice opens customer balance |
| `INVOICE_VOIDED` | `CREDIT` | Reverses finalized invoice |
| `PAYMENT_RECEIVED` | `CREDIT` | Payment received or applied |
| `PAYMENT_REVERSED` | `DEBIT` | Reverses payment |
| `CREDIT_NOTE_ISSUED` | `CREDIT` | Credit note available or applied |
| `CREDIT_NOTE_VOIDED` | `DEBIT` | Reverses credit note |
| `REFUND_ISSUED` | `DEBIT` | Cash refunded |
| `WRITE_OFF` | `CREDIT` | Receivable written off |
| `OPENING_BALANCE` | `DEBIT` / `CREDIT` | Opening AR migration entry |

Inside mutating transactions, `apps/billing-api/src/modules/customers/customers-ar.repository.ts` recomputes (rather than delta-adjusting) customer AR balances:

- `outstandingReceivable` = sum of `amountDue` across `OPEN`, `SENT`, `PARTIALLY_PAID`, and `OVERDUE` invoices.
- `unusedCredits` = sum of unapplied `SUCCEEDED` payment remainders plus `OPEN` credit-note balances.

`customer-account.service.ts` builds `object: 'customer_account'` with lifetime billed/paid totals, `outstandingReceivable`, `availableCredit`, `netPosition`, and up to 100 recent `customer_ledger_entry` rows.

### Items `sourceAppId` attribution scoping

Billing keeps a single shared item pool per tenant. Tenant reads (`GET /api/v1/items`, validated by strict `activeQuerySchema`) return the full tenant item pool without a `sourceAppId` query parameter. Integration callers (`GET /api/v1/integrations/organizations/:organizationId/items`) are automatically scoped to their verified app's `sourceAppId` derived from the integration credential.

## Side effects

{% side-effects title="What else happens during billing runs and AR mutations" async=true %}
- **Writes:** Creates `SubscriptionBillingRun`, finalized or draft `Invoice` + `InvoiceLine` rows, append-only `CustomerLedgerEntry` rows, and recomputed customer `outstandingReceivable` / `unusedCredits`.
- **Outbox:** Enqueues `SubscriptionNotificationOutbox` rows for lifecycle emails and Core subscription status sync rows delivered by `POST /api/v1/admin/billing/core-status/reconcile`.
- **Events:** Emits `BillingEvent` audit records (`evt_*`) and `SubscriptionEvent` records (`sev_*`).
{% /side-effects %}

## When something fails

| Failure | Recovery |
| --- | --- |
| Billing sweep encounters a transient database or downstream error mid-batch | `SubscriptionBillingRun` records `FAILED` with `errorCode`/`errorMessage`; re-run `POST /api/v1/admin/billing/run` or let the next scheduled sweep process remaining due subscriptions without duplicating already-succeeded periods. |
| Core subscription status delivery lags behind Billing state | Call `POST /api/v1/admin/billing/core-status/reconcile` (`security: { kind: 'admin' }`) to deliver pending committed status changes without running billing sweeps. |
| Customer AR cache drifts after an out-of-band fix | Recompute inside a customer transaction via `customers-ar.repository.ts`; ledger rows remain append-only source of truth. |

## Used by

{% used-by targets=["overview:BILL/876-billing-overview", "overview:INV/876-invoice-overview"] %}
- Billing sweep and scheduled billing jobs (`apps/billing-api/src/modules/billing-jobs/`).
- Customer statements and account views in 876 Invoice (`apps/invoice/src/app/(app)/customers/`).
{% /used-by %}

## Implementation and decisions

{% source path="apps/billing-api/prisma/schema/enums.prisma" role="owner" /%}
{% source path="apps/billing-api/prisma/schema/subscription-billing-run.prisma" symbol="SubscriptionBillingRun" role="owner" /%}
{% source path="apps/billing-api/prisma/schema/customer-ledger-entry.prisma" symbol="CustomerLedgerEntry" role="owner" /%}
{% source path="apps/billing-api/src/modules/billing-engine/billing-engine.routes.ts" symbol="createBillingEngineRouter" role="owner" /%}
{% source path="apps/billing-api/src/modules/subscriptions/repositories/create.ts" role="owner" /%}
{% source path="apps/billing-api/src/modules/subscriptions/repositories/charges.ts" role="enforcer" /%}
{% source path="apps/billing-api/src/modules/customers/customers-ar.repository.ts" role="enforcer" /%}
{% source path="apps/billing-api/src/modules/customers/customer-account.service.ts" role="owner" /%}
{% source path="apps/billing-api/src/modules/catalog/catalog.controller.ts" symbol="catalogController" role="enforcer" /%}
