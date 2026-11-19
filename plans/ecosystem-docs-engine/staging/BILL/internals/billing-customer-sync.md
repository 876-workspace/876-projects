---
title: Billing customer sync outbox
summary: Core-driven durable outbox ensuring every Core organization and user exists as a customer in the platform Billing tenant.
layer: internals
kind: architecture
sources:
  - apps/api/src/services/billing-customer-sync.ts
  - apps/api/src/services/billing-customer-sync.repository.ts
  - apps/api/src/workers/billing-customer-dispatch.ts
  - apps/api/src/workers/billing-customer-dispatch.repository.ts
  - apps/api/src/modules/billing/billing.routes.ts
  - apps/api/vercel.json
  - apps/billing-api/src/modules/customers/customers.internal-routes.ts
replaces:
  - /root/projects/876/docs/billing-customer-sync.md
---

# Billing customer sync outbox

Core Identity maintains a durable transactional outbox (`billing_customer_outbox`) that ensures every Core organization and user exists as a `Customer` inside Billing's platform tenant (`BILLING_PLATFORM_TENANT_SLUG`, default `efesto`).

## Outbox delivery flow

{% sequence title="Core to Billing customer ensure flow" actors=[{id:"core",label:"Core API"},{id:"outbox",label:"billing_customer_outbox"},{id:"worker",label:"Customer Sync Dispatcher"},{id:"billing",label:"Billing API"}] %}
{% sequence-step from="core" to="outbox" label="Write org/user + enqueue customer.ensure in same DB transaction" sync=true /%}
{% sequence-step from="worker" to="outbox" label="Claim batch (pending/failed due or stale lock > 5m)" sync=true /%}
{% sequence-step from="worker" to="billing" label="POST /api/v1/admin/customers/ensure (scoped billing.platform.manage token, x-request-id=<outbox id>)" sync=true /%}
{% sequence-step from="billing" to="worker" label="Upsert CORE_ORGANIZATION or CORE_USER customer on platform tenant" sync=true /%}
{% sequence-step from="worker" to="outbox" label="Mark delivered or failed with exponential backoff" sync=true /%}
{% /sequence %}

## Event lifecycle and deduplication

| Status | Meaning |
| --- | --- |
| `pending` | Enqueued; eligible once `available_at <= now`. |
| `processing` | Claimed by dispatcher (`locked_at` set, `attempt_count` incremented). Stale locks older than 5 minutes (`locked_at <= now - 300`) are reclaimed automatically. |
| `delivered` | Billing returned 2xx; `delivered_at` recorded. |
| `failed` | Delivery failed; retried after exponential backoff `min(3600, 5 * 2^min(attempt_count, 10))` seconds (10s after the first attempt, then 20s, 40s, ... capped at 3600s), with `last_error` truncated to 2000 characters. |

- **Enqueue deduplication:** If an outbox row already exists for `(subject_type, subject_id)` in `pending` or `processing` status, enqueueing again is a no-op.
- **Credential pre-check:** `dispatchBillingCustomerSyncOnce` resolves Core's scoped Billing service credential (`getCoreServiceCredential().headersFor('billing')`, scope `billing.platform.manage`) *before* claiming rows so a missing or rejected credential returns `{ configured: false }` without burning retry attempts across the queue.

## Payload and Billing identity mapping

`customerEventPayload` (`apps/api/src/services/billing-customer-sync.ts`) posts to `POST {BILLING_API_URL}/api/v1/admin/customers/ensure` with a 15-second timeout and `x-request-id: <outbox id>`:

| Core subject | `customerType` | `customerKind` | Billing unique key |
| --- | --- | --- | --- |
| Organization | `CORE_ORGANIZATION` | `BUSINESS` | `(tenantId, organizationId)` |
| User | `CORE_USER` | `INDIVIDUAL` | `(tenantId, userId)` |

On an existing match, Billing updates display `name` / `email` and returns the customer ID; on a concurrent create race (`409`), Billing re-reads by identity.

## Admin and cron endpoints

| Endpoint | Security | Behavior |
| --- | --- | --- |
| `POST /billing/customer-sync/dispatch` | `admin` | Runs `dispatchBillingCustomerSyncOnce` and returns `{ object: 'billing_customer_sync_dispatch', claimed, delivered, failed, configured }`. |
| `GET /billing/customer-sync/cron` | `scheduler` (`CRON_SECRET`) | Scheduled daily at `0 5 * * *` (05:00 UTC) in `apps/api/vercel.json`. |
| `POST /billing/customer-sync/reconcile` | `admin` | Enqueues `customer.ensure` for every organization and user not already `pending` or `processing`. Pair with dispatch (loop until `claimed: 0`) to drain backfills. |

## Environment configuration

| Variable | Owner | Purpose |
| --- | --- | --- |
| `BILLING_API_URL` | Core | Base URL of `apps/billing-api`. |
| `API_876_SECRET_KEY` (Core service credential) | Core | Exchanged for an audience-bound `billing.platform.manage` token (replaces retired `BILLING_INTERNAL_KEY`). |
| `FINANCE_PROVISIONING_BATCH_SIZE` | Core | Default outbox claim batch size (default `25`). |
| `CRON_SECRET` | Core | Bearer token Vercel Cron presents to `/billing/customer-sync/cron`. |
| `BILLING_PLATFORM_TENANT_SLUG` | Billing | Platform tenant receiving ensured customers (default `efesto`). |

## Used by

{% used-by targets=["architecture:BILL/billing-catalog-and-subscription-sync", "overview:BILL/876-billing-overview"] %}
- Core organization provisioning and user creation/signup flows (`apps/api/src/modules/{organizations,users,auth}`).
- Platform Billing customer administration in Console (`apps/console`).
{% /used-by %}

## Implementation and decisions

{% source path="apps/api/src/services/billing-customer-sync.ts" symbol="customerEventPayload" role="owner" /%}
{% source path="apps/api/src/workers/billing-customer-dispatch.ts" symbol="dispatchBillingCustomerSyncOnce" role="owner" /%}
{% source path="apps/api/src/modules/billing/billing.routes.ts" symbol="createBillingRouter" role="owner" /%}
{% source path="apps/api/vercel.json" role="owner" /%}
{% source path="apps/billing-api/src/modules/customers/customers.internal-routes.ts" role="owner" /%}
