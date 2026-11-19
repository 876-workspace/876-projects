---
title: Accounting providers (Zoho Books) sync and adoption runbook
summary: Configuring Zoho Books OAuth connections, coalescing projection outbox, preview-and-adopt imports, and operational safety rules in 876 Billing.
layer: operations
kind: runbook
sources:
  - apps/billing-api/src/modules/accounting-providers/accounting-providers.routes.ts
  - apps/billing-api/src/modules/accounting-providers/accounting-sync.routes.ts
  - apps/billing-api/src/modules/accounting-providers/accounting-providers.service.ts
  - apps/billing-api/src/modules/accounting-providers/accounting-sync.service.ts
  - apps/billing-api/src/modules/accounting-providers/accounting-import.service.ts
  - apps/billing-api/prisma/schema/accounting-provider.prisma
  - apps/billing-api/.env.example
  - packages/billing/src/admin/client.ts
replaces:
  - /root/projects/876/docs/billing/accounting-providers.md
---

# Accounting providers (Zoho Books) sync and adoption runbook

**Owner:** 876 Billing (`apps/billing-api/src/modules/accounting-providers`, `@876/billing/admin`)

876 Billing owns the canonical financial model while external accounting systems (starting with Zoho Books) act as asynchronous projection targets. Provider identifiers never appear on canonical financial tables; they live exclusively in `billing_provider_references`.

## Trigger and deployment

- **Transactional outbox:** PostgreSQL triggers enqueue projection rows into `billing_accounting_provider_sync_jobs` inside the same transaction as canonical Billing writes to **customers, items, estimates/quotes, invoices, recurring invoices (subscriptions), and payments** (plus parent re-enqueues on child line or allocation edits). Provider network I/O never runs on customer-facing request paths.
- **Coalescing generations:** Jobs coalesce by `(connection, resource_type, resource_id)` and increment `generation` on each enqueue. Workers acknowledge only the exact `generation` claimed, preventing stale provider responses from overwriting newer local edits.
- **Bounded worker sweep:** `POST /internal/accounting-sync` (authenticated with a Core-issued scoped service token holding `billing.jobs.run`; static `BILLING_SCHEDULER_KEY` headers are not accepted) runs bounded batches (`ACCOUNTING_PROVIDER_SYNC_BATCH_SIZE`, default `10`) using `FOR UPDATE SKIP LOCKED` when `ACCOUNTING_PROVIDER_SYNC_ENABLED=true`.
- **Database rollout:** Apply Billing Prisma migrations in CI or operator shells before enabling `ACCOUNTING_PROVIDER_SYNC_ENABLED` — never during server cold start.

## Health and dependencies

| Table / Dependency | Responsibility |
| --- | --- |
| `billing_accounting_providers` | Provider catalog (including `aprov_zoho_books`). |
| `billing_accounting_provider_connections` | Tenant-owned OAuth connection state, mode (`mirror`), Zoho org binding, and last sync/error timestamps. |
| `billing_provider_references` | Unique `(provider, external_type, external_id)` mappings indexed by `(resource_type, resource_id)` and linked via `accounting_provider_connection_id`. |
| `billing_accounting_provider_sync_jobs` | Coalescing outbox with generation locks, retries, backoff, and `blocked` state for non-retryable provider errors. |
| WorkOS Vault / `SECURE_FIELD_KEY` | Seals Zoho OAuth refresh tokens at rest; API serializers never return token material. |

## Roll back and recovery

### Setting up and connecting a Zoho Books organization

{% steps variant="numbered" %}
{% step title="Configure Zoho OAuth environment variables with sync paused" scope="operator" %}
Keep `ACCOUNTING_PROVIDER_SYNC_ENABLED=false` while configuring `ZOHO_BOOKS_CLIENT_ID`, `ZOHO_BOOKS_CLIENT_SECRET`, `ZOHO_BOOKS_REDIRECT_URI` (pointing to `/api/v1/providers/zoho-books/oauth/callback`), and `ZOHO_BOOKS_ACCOUNTS_DOMAIN` (default `https://accounts.zoho.com`, or an allowlisted regional Zoho domain such as `.eu`, `.in`, `.com.au`).
{% /step %}
{% step title="Create and authorize the connection via operator client" scope="operator" %}
Using `@876/billing/admin` (`createBillingOperatorClient` with a scoped `billing.platform.manage` credential):
1. Call `accountingProviders.list()` and `accountingProviders.connections.create({ organizationId, providerId: 'aprov_zoho_books', name, mode: 'mirror' })`.
2. Call `connections.authorize()` and open the returned `authorizeUrl` to complete Zoho OAuth consent; Billing's callback exchanges and seals the refresh token.
3. Call `connections.validate()` to verify access to the selected Zoho Books organization.
{% /step %}
{% step title="Preview and explicitly adopt existing Zoho customers and items" scope="operator" %}
Import uses **preview + explicit adoption**, never blind bulk insertion, and supports **customers and items only** (historical estimates, invoices, subscriptions, and payments are not auto-imported to prevent corrupted ledgers or numbering):
1. List remote candidates via `connections.imports.list({ organizationId, connectionId, resourceType: 'customer' | 'item', page, perPage })`. Candidates already linked include `mappedResourceId`.
2. Link matching canonical records via `connections.imports.adopt({ organizationId, connectionId, resourceType, resourceId, externalId })`. Billing verifies both sides and enforces uniqueness across connections (`re-adopting` the same pair is idempotent; `imports.release()` removes a link without deleting either record).
{% /step %}
{% step title="Queue initial reconciliation and enable sync" scope="operator" %}
Call `connections.reconcile({ organizationId, connectionId, resourceTypes: ['customer', 'item', 'invoice'] })` to enqueue canonical state projection, then set `ACCOUNTING_PROVIDER_SYNC_ENABLED=true`.
{% /step %}
{% step title="Disable a connection cleanly if rollback is needed" scope="operator" expanded=false %}
Disable the connection via the admin endpoint to clear the sealed refresh token and OAuth state without deleting any canonical Billing data, or set `ACCOUNTING_PROVIDER_SYNC_ENABLED=false` globally to halt projection workers immediately.
{% /step %}
{% /steps %}

## Limits and alerts

- **876 Billing remains authoritative after adoption:** Archived customers and items project as provider active/inactive updates rather than hard deletes; hard-deleted local records propagate deletion where supported.
- **Minor-unit conversion at adapter boundary only:** Monetary values stay integer minor units inside Billing and convert to Zoho decimals solely inside the Zoho adapter using the currency's fraction digits.
- **Strict Zod response validation:** Every remote provider response is runtime-validated before Billing accepts it.
- **Management UI status:** Standalone 876 Books (`apps/books`, which hosted `/settings/accounting-providers`) is frozen and 876 Invoice intentionally omits accounting-provider UI; operator management runs through the `/api/v1/admin/accounting-providers*` API and `@876/billing/admin` client.

## Known failures

| Symptom | Cause | Mitigation |
| --- | --- | --- |
| Connection moves to `error` status | Zoho OAuth token revoked, expired, or lacking organization permission. | Re-run `connections.authorize()` and `connections.validate()`, then retry blocked jobs. |
| Outbox job enters `blocked` status | Non-retryable provider validation or mapping error (for example duplicate external name or invalid tax code). | Inspect the job error code, resolve the conflict in Billing or Zoho, and queue reconciliation for the affected resource type. |
| `imports.adopt` rejected | Remote Zoho `externalId` is already mapped to another local record or another Zoho connection. | Release the conflicting mapping first if intended, or choose the existing canonical Billing record. |
| `POST /internal/accounting-sync` returns `401` / `403` | Caller missing a Core-issued service token with `billing.jobs.run`. | Mint a `billing.jobs.run` scoped token instead of the retired `BILLING_SCHEDULER_KEY`. |

## Settings and sources

| Variable | Default | Secret | Purpose |
| --- | --- | --- | --- |
| `ACCOUNTING_PROVIDER_SYNC_ENABLED` | `false` | No | Master switch enabling `/internal/accounting-sync` claims. |
| `ACCOUNTING_PROVIDER_SYNC_BATCH_SIZE` | `10` | No | Max coalesced jobs claimed per worker sweep. |
| `ZOHO_BOOKS_CLIENT_ID` | — | No | Zoho OAuth application client ID. |
| `ZOHO_BOOKS_CLIENT_SECRET` | — | Yes | Zoho OAuth client secret (`<SECRET_VALUE>`). |
| `ZOHO_BOOKS_REDIRECT_URI` | — | No | Exact registered OAuth callback URL (`/api/v1/providers/zoho-books/oauth/callback`). |
| `ZOHO_BOOKS_ACCOUNTS_DOMAIN` | `https://accounts.zoho.com` | No | Allowlisted Zoho regional accounts origin. |

{% source path="apps/billing-api/src/modules/accounting-providers/accounting-providers.routes.ts" role="owner" /%}
{% source path="apps/billing-api/src/modules/accounting-providers/accounting-sync.routes.ts" symbol="createInternalAccountingProvidersRouter" role="owner" /%}
{% source path="apps/billing-api/src/modules/accounting-providers/accounting-sync.service.ts" role="owner" /%}
{% source path="apps/billing-api/src/modules/accounting-providers/accounting-import.service.ts" role="owner" /%}
{% source path="apps/billing-api/prisma/schema/accounting-provider.prisma" role="owner" /%}
{% source path="apps/billing-api/.env.example" role="owner" /%}
{% source path="packages/billing/src/admin/client.ts" symbol="createBillingOperatorClient" role="caller" /%}
