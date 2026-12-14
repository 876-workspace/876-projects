# Move the Customers module onto the customers provider

Issue: PROJ-818, PROJ-820 · Plan: Customer directory independent of Billing, Phase 3 · Worker: Codex Sol medium

## Objective

The Customers module reads and writes customers and contacts only through `providers.customers`, customer IDs are provider-neutral, and finance sections are optional and isolated. Stop when a standalone install manages customers end to end with Billing local.

## Read first

D02, D03, D06. `apps/api/src/modules/customers/billing.ts` (every `*BillingCustomer*` / `*BillingContact*` helper), `provider-capabilities.ts`, `customers.service.ts`, `customers.routes.ts`, `crm.ts`, `contact-access.service.ts`; schema `apps/api/prisma/schema/customers.prisma` and `finance.prisma:7`; web `src/features/customers/`.

## Steps

1. New `apps/api/src/modules/customers/directory.ts` wrapping `providers.customers` with the same `ServiceResult` style; move `listBillingCustomers`, `retrieveBillingCustomer`, `lookupBillingCustomersMap`, `retrieveBillingContact`, `verifyBillingContactIfInspectable` there under neutral names (`listCustomers`, …). Errors: `projects/customers-unavailable` (502), `projects/customer-not-found` (404), `projects/customers-read-only` (409) when an operation is not offered.
2. Add create, update, archive and contact routes to `customers.routes.ts` that call the provider (permissions `customers.create` / `customers.update` / `customers.archive`; add them to the permission registry if missing). Gate customer routes only on the Customers module and these permissions, never on Billing or Invoice access (D07).
3. D02 rename: one migration renaming `billing_customer_id` → `customer_id` on `projects_customer_project_links`, `projects_engagements`, client requests, agreements, contact access, contact login tokens, contact sessions, and the finance table; update Prisma fields, indexes' names, services, serializers, SDK types (`sdk/src`), web code (about 20 files reference `billingCustomerId`; `grep -rln billingCustomerId apps src sdk`). No aliases.
4. `billing.ts` keeps only quotes, invoices and billing projects. Each customer-page section that uses them is its own endpoint or `Promise.allSettled` branch, gated by `customersBilling.createClient()` exposing the operation (D06).
5. Web: customer list and detail pages use the new fields; create and edit forms and contacts tab appear when the provider's capabilities allow; quotes, invoices and billing project sections render their own empty or error state.
6. Remove Phase 1's `customers-billing-not-configured` path for customer reads; it no longer applies.

## Tests

Module tests under `apps/api/src/modules/customers/__tests__` updated for the rename and the provider; new tests: Billing local + customers local lists and creates; Billing client throwing leaves customer retrieve working and only the quotes section failing. Web tests for the sections. Run only touched test files; the orchestrator runs the migration on a scratch database.
