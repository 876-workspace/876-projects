---
title: Invoice product-owned API boundaries and resource proxy
summary: Explicit same-origin route registration, per-resource member vs app proxy authority, and bounded server clients in 876 Invoice.
layer: internals
kind: architecture
sources:
  - apps/invoice/src/lib/api/resource-manifest.ts
  - apps/invoice/src/lib/api/resource-proxy.ts
  - apps/invoice/src/lib/api/backend-boundary.test.ts
  - apps/invoice/src/lib/api/resource-manifest.test.ts
  - apps/invoice/src/lib/clients/billing-integration/index.ts
  - apps/invoice/src/lib/clients/billing-config.ts
  - packages/invoice/package.json
replaces:
  - /root/projects/876/docs/architecture/product-api-boundaries.md
  - /root/projects/876/docs/876-invoice.md
---

# Invoice product-owned API boundaries and resource proxy

876 Invoice owns a product-specific same-origin HTTP surface under `apps/invoice/src/app/api/<resource>` so the browser speaks exclusively in product nouns (`/api/customers`, `/api/invoices`, `/api/payments`, `/api/documents`, etc.) while Billing's versioned URL topology, service credentials, and cross-product auth remain strictly server-side.

## Boundary topology

{% sequence title="Invoice browser and RSC access patterns" actors=[{id:"browser",label:"Invoice Browser"},{id:"bff",label:"Invoice Next.js BFF"},{id:"rsc",label:"Invoice RSC"},{id:"billing",label:"Billing API"}] %}
{% sequence-step from="browser" to="bff" label="Same-origin /api/<resource> (session cookie)" sync=true /%}
{% sequence-step from="bff" to="bff" label="Verify session, active org, module gate, finance permission, deniedPaths" sync=true /%}
{% sequence-step from="bff" to="billing" label="proxy876BillingRequest (member token or app integration credential)" sync=true /%}
{% sequence-step from="rsc" to="billing" label="Direct server call via bounded client (no HTTP loopback)" sync=true /%}
{% /sequence %}

## Explicit route registration (`RESOURCE_POLICIES`)

Instead of a wildcard `/api/v1/*` rewrite or global `billing-gateway/[...path]` pass-through, every proxied Billing capability must be declared in `apps/invoice/src/lib/api/resource-manifest.ts` (`RESOURCE_POLICIES`) and mounted under its own directory in `apps/invoice/src/app/api/<resource>/`:

- **Explicit authority declaration:** Each entry declares `authority.kind`:
  - `'member'`: proxies using the signed-in user's Core access token (`session.accessToken`) and active `organizationId` against Billing's tenant path (`authority.billingPath`), letting Billing tenant permissions remain authoritative.
  - `'app'`: proxies using the Invoice application integration credential with a mandatory `reason` string explaining why the member route is not yet used (for example preserving source attribution or replay protection on customer creates).
- **Module and permission gating:** Every entry specifies `read`, `write`, optional `export` finance/app permissions, optional `readPaths` regexes (allowing read-only `POST` report runs under `reports:read`), optional `module` gate evaluated via `evaluateInvoiceModuleGate`, and optional `deniedPaths` regexes (such as blocking `account-number` access on `bank-accounts`).
- **Active surface breadth:** `apps/invoice/src/app/api/` registers over 70 named top-level resource directories spanning finance (`invoices`, `recurring-invoices`, `quotes`, `payments`, `refunds`, `sales-receipts`, `credit-notes`, `customers`, `items`, `item-variants`, `item-media`, `price-lists`, `expenses`, `expense-categories`, `mileage`, `mileage-rates`, `vehicles`, `tax-rates`, `tax-authorities`, `currencies`, `payment-modes`, `payment-terms`, `salespeople`, `custom-fields`, `reports`), document rendering & email (`branding`, `document-templates`, `document-template-assets`, `document-template-selections`, `document-sequences`, `documents`, `document-email-attachments`, `email-domains`, `email-senders`, `email-connections`, `email-templates`, `email-preferences`, `reminder-policy`, `subscription-preferences`), Time (`projects`, `time-entries`, `timers`, `timesheets`, `time-billings`, `time-preferences`, `client-approvals`), Work (`calendars`, `calendar-sync`, `tasks`, `task-lists`, `events`, `reminders`, `my-work`), CRM (`requests`, `support`), and identity/organization (`auth`, `members`, `invites`, `roles`, `app-memberships`, `modules`, `onboarding`, `organization`).

## Server Components and bounded clients

- Server Components never HTTP-loop back through `/api/*`. They call request-scoped bounded clients under `apps/invoice/src/lib/clients/` (`billing`, `billing-integration` via `getInvoiceBillingIntegration()`, `billing-tenants`, `account`, `platform`, `platform-app`, `workspace`, `communications`, `crm`, `crm-support`, `storage`, `time`, `work`).
- Feature pages never construct raw `fetch` calls to service URLs or manually pass `organizationId` into Billing paths.
- Browser code uses `@876/invoice` session resources (`packages/invoice/src/session/resources/*`) pointed at same-origin `/api/*`.

## Regression contract

Automated tests in `apps/invoice/src/lib/api/` (`backend-boundary.test.ts`, `resource-manifest.test.ts`, `handwritten-module-coverage.test.ts`) enforce that:

1. Next.js config does not rewrite `/api/v1/*` to a Billing gateway.
2. No global `billing-gateway/[...path]` handler exists.
3. Every proxied resource has an explicit manifest policy, module gate, and permission mapping.
4. Feature routes do not construct Billing integration clients directly.
5. Billing API permissions and integration scopes remain the final authorization boundary.

## Used by

{% used-by targets=["overview:INV/876-invoice-overview", "quickstart:INV/send-your-first-invoice-email"] %}
- All 876 Invoice pages and `@876/invoice` browser session resources.
- Console embedded Invoice sections contributing through `@876/invoice` and Billing API.
{% /used-by %}

## Implementation and decisions

{% source path="apps/invoice/src/lib/api/resource-manifest.ts" symbol="RESOURCE_POLICIES" role="owner" /%}
{% source path="apps/invoice/src/lib/api/resource-proxy.ts" symbol="createInvoiceResourceRoute" role="enforcer" /%}
{% source path="apps/invoice/src/lib/api/backend-boundary.test.ts" role="test" /%}
{% source path="apps/invoice/src/lib/clients/billing-integration/index.ts" symbol="getInvoiceBillingIntegration" role="owner" /%}
{% source path="packages/invoice/package.json" role="owner" /%}
