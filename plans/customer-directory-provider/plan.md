---
title: Customer directory independent of Billing
---
Owner, 2026-12-14: Projects is open source and must manage customers on its own, while hosted organizations see the same customer in Projects, Invoice and CRM without two codebases. Revised 2026-12-15 against the provider registry and product modules plans, with full Briefs for every remaining phase. Planning only until the owner starts implementation; a cloud agent (Claude Duet) implements one phase per pull request into `feat/customers-provider`.

## Summary

Checked on Projects main `8b3cb440a` and 876 main `9b827e04a` (2026-12-15; ownership notes on PROJ-816):

- **876 Billing owns customers.** `apps/billing-api/prisma/schema/customer.prisma` `Customer` and `contact.prisma` `Contact`. Billing exposes service-credential routes under `/integrations/organizations/:organizationId/customers` (list with `q`, `ids`, `status`, `cursor`, `limit`; create; retrieve; update; delete) with scopes `billing.customers.read` and `billing.customers.write`, and no `module` check. Contacts exist only on tenant routes (`/customers/:customerId/contacts`), which need a signed-in user.
- **Projects has no customer table.** Seven Customers-module tables and `finance.prisma:7` store `billingCustomerId`; 35 API files and 28 web or SDK files use the name. Every customer read goes through `apps/api/src/modules/customers/billing.ts` (`listBillingCustomers`, `retrieveBillingCustomer`, `lookupBillingCustomersMap`, `retrieveBillingContact`, `verifyBillingContactIfInspectable`), called from `customers.service.ts`, `requests.service.ts`, `contact-access.service.ts`, `contact-session.service.ts`, `renewals.service.ts`, `agreements.service.ts` and `triage.service.ts`.
- **Neither deployment has customers today.** The local Billing provider has no `customers` operations, and the hosted 876 Billing provider's `createClient()` returns only `invoices` (`packages/projects-provider-876/src/providers/billing/876.ts`). Phase 1 (PROJ-817, merged in pull request 101, `d9580e392`) made the page show an empty state instead of a 502. PROJ-867 records that the wrapper checks `retrieve`, not `list`.
- **Permissions.** The Customers router checks `projects.view` for reads and `projects.edit` for writes (`customers.routes.ts`); there are no `customers.*` permissions.

The fix is a separate **customers provider**, registered through the provider registry, with a local implementation in the Projects database and an `876` implementation in the private package that calls Billing:

```text
Customers module (routes, services)           one code path
        │
providers.customers.createClient(context)     registry key "customers"
        │
 ┌──────┴──────────────────────┐
 local (built-in)               876 (private package)
 projects_local_customers       Billing integration routes for customers
 projects_local_customer_contacts   and new integration routes for contacts
```

Billing stays a separate, optional provider for quotes, invoices and billing projects; each customer-page section that uses it is shown only when its operation exists and fails on its own.

## Roadmap standard

First implementation of the business domain standard (`plans/projects-platform-roadmap/`, platform D03). Platform D04, D05, D06, D07, D09 and D11 apply. The activity row of the standard is deferred with a removal condition (D08).

## Decisions

- D01 Customers is its own provider, separate from Billing
- D02 Customer references become provider-neutral customer IDs
- D03 Hosted Projects stores links only, never a customer copy
- D04 The customers key registers through the provider registry
- D05 Customers are the organization's own clients, scoped by tenant
- D06 Finance and request sections are optional and isolated
- D07 Customers has its own permissions and entitlement
- D08 Customer activity waits for the shared activity timeline
- D09 Hosted contacts use new Billing integration routes

## Phases

| Phase | Name | Issue | Brief | Repository | Depends on |
| --- | --- | --- | --- | --- | --- |
| Phase 1 | Customers page without hosted Billing | PROJ-817 | `briefs/01-customers-page-without-billing.md` | 876-projects | Done (pull request 101) |
| Phase 2 | Customers provider contract and local implementation | PROJ-818 | `briefs/02-customers-provider-and-local.md` | 876-projects | Provider registry Phase 1 merged |
| Phase 3 | Customers module on the customers provider | PROJ-818, PROJ-820, PROJ-867 | `briefs/03-customers-module-on-the-provider.md` | 876-projects | Phase 2; product modules Phase 2 merged |
| Phase 4 | Hosted 876 customers adapter | PROJ-819 | `briefs/04-hosted-876-customers-adapter.md` | 876 | Phases 2 and 5; provider registry Phase 2 |
| Phase 5 | Customers provider contract tests | PROJ-821 | `briefs/05-customers-provider-contract-tests.md` | 876-projects | Phase 2 (can run beside Phase 3) |
| Phase 6 | Customers provider documentation | PROJ-818 | `briefs/06-customers-provider-documentation.md` | 876 Projects docs | All |

Order: provider registry Phase 1, then Phase 2, then Phase 5 and Phase 3 (either order, separate pull requests), then Phase 4 with the registry's release, then Phase 6.

## Risks

| Risk | Mitigation |
| --- | --- |
| The rename touches about 63 files and seven tables | One migration with `RENAME COLUMN` (no data copy); Phase 3 lists every table; scratch-database check before merge |
| Hosted users lack the new `customers.*` permissions | Phase 4 adds them to the hosted role grants; the release runs the Core access seed |
| Billing refuses service-credential customer writes | Integration routes check scopes only (verified 2026-12-15); Phase 4 verifies on dev |
| Local and hosted drift | Phase 5 conformance suite runs against both |
| Local customers duplicate CRM rules | Local stays minimal (platform D10): fields in D01 only |

## Verification

- Scoped tests per phase.
- Standalone smoke (orchestrator): `BILLING_PROVIDER=local CUSTOMERS_PROVIDER=local`; create a customer and contact, link it to a project, open the customer page; quotes and invoices sections hidden.
- Hosted smoke (orchestrator, dev with the 876 provider): a customer created in Projects appears in Invoice and the reverse; a Billing outage leaves the customer list usable and only the finance sections failing.
- `pnpm typecheck` once at the end in both repositories.

## Out of scope

- CRM requests through a provider (Requests, Work and Time Goal).
- Moving existing data between providers; D02 documents the manual procedure.
- Customer activity events (D08).
