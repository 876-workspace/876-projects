# Show the Customers page when hosted Billing is absent

Issue: PROJ-817 · Plan: Customer directory independent of Billing, Phase 1 · Worker: Codex Sol medium

## Objective

Stop the Customers page returning a 502 on installs without hosted Billing. Small, standalone fix; merges before the provider work.

## Facts

- `apps/api/src/modules/customers/billing.ts:301` `listBillingCustomers` already returns `projects/customers-billing-not-configured` when `client.customers?.list` is missing; `retrieveBillingCustomer` (line 321) and others return `billingUnavailable()` (502) instead.
- Errors: `apps/api/src/modules/customers/kernel/errors.ts`.
- Web page: find the Customers list page under `src/app/(app)/customers/` and its data component in `src/features/customers/`.

## Change

1. Every helper in `billing.ts` returns `projects/customers-billing-not-configured` (make its HTTP status 409 with message "Customers need a customers provider. Set CUSTOMERS_PROVIDER or connect Billing.") when the operation is missing, and keeps `billing-unavailable` only for real failures.
2. The web list and detail pages render an empty state for `customers-billing-not-configured`: title "Customers are not set up", body naming the setting, no error toast. Real 502s keep the existing error boundary.

## Tests

`apps/api/src/modules/customers/__tests__` for the helpers with a client lacking `customers`; the page data component test for the empty state. Run only those.
