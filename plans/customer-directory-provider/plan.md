---
title: Customer directory independent of Billing
---
Owner, 2026-12-14: the Customers sidebar item opens to "The billing service is currently unavailable." Projects is open source and must manage customers on its own, while hosted organizations must see the same customer in Projects, Invoice and CRM without two codebases. Accepted as proposed; the next orchestrator reviews and may edit before launch.

## Summary

Checked 2026-12-14 (Projects main f53314f07, 876 main 4c8b821dd; full notes on PROJ-816):

- **876 Billing owns customers.** `apps/billing-api/prisma/schema/customer.prisma` `Customer` and `contact.prisma` `Contact`, with generic routes in `apps/billing-api/src/modules/customers/customers.routes.ts` (list, create, retrieve, update, delete, contacts CRUD, activity). CRM's `CustomerProfile` is keyed by `billingCustomerId`.
- **Projects has no customer table.** `CustomerProjectLink`, `Engagement` and the other Customers-module tables store `billingCustomerId` (`apps/api/prisma/schema/customers.prisma`). All reads go through `apps/api/src/modules/customers/billing.ts` (`listBillingCustomers`, `retrieveBillingCustomer`, `lookupBillingCustomersMap`, `retrieveBillingContact`, …), which call `providers.billing.createClient().customers`.
- **The bug.** The local Billing provider (`apps/api/src/providers/billing/local.ts`) has no `customers` operations, so standalone installs get `projects/billing-unavailable` (502), and hosted installs lose the whole page when Billing is down.

The fix is a separate **customers provider**, the reference pattern for requests, Work and Time:

```
Customers module (routes, service)          one code path
        │
providers.customers.createClient(ctx)       new provider key
        │
 ┌──────┴────────────────────┐
 local (public repo)          876 (private package)
 projects_customers +         calls 876 Billing /customers and
 projects_customer_contacts   /customers/:id/contacts
 in the Projects database     (same customer as Invoice and CRM)
```

Billing stays a separate, optional provider for quotes, invoices and billing projects, each shown only when its capability exists and failing on its own.

## Roadmap standard

This plan is the first implementation of the business domain standard in the platform architecture plan (`plans/projects-platform-roadmap/`, Issue PROJ-854). Its Decisions D03, D04, D06, D07 and D11 apply here. Customers must finish with every row of that standard met, including the conformance suite (Phase 5) and independent permissions and entitlement (D07 below).

## Phases

| Phase | Name | Issue | Brief |
| --- | --- | --- | --- |
| Phase 1 | Customers page without hosted Billing | PROJ-817 | `briefs/01-customers-page-without-billing.md` |
| Phase 2 | Customers provider contract and local implementation | PROJ-818 | `briefs/02-customers-provider-and-local.md` |
| Phase 3 | Customers module on the customers provider | PROJ-818, PROJ-820 | `briefs/03-customers-module-on-the-provider.md` |
| Phase 4 | Hosted 876 customers adapter | PROJ-819 | `briefs/04-hosted-876-customers-adapter.md` |
| Phase 5 | Customers provider contract tests | PROJ-821 | `briefs/05-customers-provider-contract-tests.md` |
| Phase 6 | Customers provider documentation | PROJ-817 | `briefs/06-customers-provider-documentation.md` |

Phase 1 is a small fix that can merge on its own today. Phases 2 to 5 follow in order, and Phase 2 starts only after the provider registry and module plans have recorded their target contracts (platform plan execution order, steps 4 and 5), so the customers provider is built against them. Phase 4 changes the private 876 repository (`packages/projects-provider-876`) and lands after Phase 2's contract is published in the Projects SDK. One implementation worker per phase (Codex Sol medium, else Gemini Neon high, else Claude Sonnet); the orchestrator reviews each full diff and commits. Branches: `fix/customers-without-billing` (Phase 1), `feat/customers-provider` in 876-projects (Phases 2, 3, 5), `feat/projects-customers-adapter` in 876 (Phase 4).

## Decisions

- D01 Customers is its own provider, separate from Billing
- D02 Customer references become provider-neutral customer IDs
- D03 Hosted Projects stores links only, never a customer copy
- D04 The customers key joins the current provider registry now
- D05 Platform customers stay outside Projects
- D06 Finance and request sections are optional and isolated
- D07 Customers has its own permissions and entitlement

## Verification

- Scoped tests per phase (listed in each Brief).
- Standalone smoke: `BILLING_PROVIDER=local CUSTOMERS_PROVIDER=local`, create a customer and contact, link it to a project, open the customer page; no 502.
- Hosted smoke (orchestrator, on dev with the 876 provider): a customer created in Projects appears in Invoice and the reverse; stopping Billing's quotes route leaves the customer page usable.
- `pnpm typecheck` once at the end in both repositories.

## Out of scope

- The generic provider registry (Goal: Provider registry without hosted-specific code); D04 explains the interim.
- CRM requests through a provider (Goal: Requests, Work and Time through providers).
- Read-only customer projections and change events; reconsider when Billing emits customer events.