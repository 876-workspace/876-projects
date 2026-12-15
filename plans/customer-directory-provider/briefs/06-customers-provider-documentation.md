# Document the customers provider

## Objective

876 Projects docs explain how Customers works on self-hosted and hosted installs, how to pick a provider and how to write one, written from the merged code.

Tracking: Issue PROJ-818; plan "Customer directory independent of Billing", Phase 6; local docs worker after Phases 2 to 5 merge. No repository files except the report.

## Read first

The merged code of Phases 2 to 5, Decisions D01 to D09, the provider registry docs page from that plan's Phase 5.

## Requirements

Publish with the `docs.write` workflow to project PROJ, Stripe-style pages:

1. Customers: what the module does, the permissions (`customers.view|create|edit|archive`), what is hidden when a capability is off.
2. Customers providers: `CUSTOMERS_PROVIDER`, the `local` provider and its tables, the hosted `876` provider and its Billing scope (external customers only).
3. Writing a customers provider: the contract, capabilities, error codes, and running `customersProviderContract`.

Every code reference must exist in the merged code. No repository docs folder.

## Deliverables

- Published pages and their ids in the report at `plans/customer-directory-provider/reports/06-customers-provider-documentation.md`.
