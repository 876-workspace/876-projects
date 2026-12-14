# Implement the hosted 876 customers adapter

Issue: PROJ-819 · Plan: Customer directory independent of Billing, Phase 4 · Worker: Codex Sol medium

## Objective

Work in the 876 repository at `/root/projects/876`.

`@876/projects-provider-876` provides the `customers` capability by calling 876 Billing's customer routes. Stop when the hosted provider passes the Phase 5 contract suite against a dev Billing API.

## Facts

- Provider package: `packages/projects-provider-876/src/providers/` (copy the structure of `billing/`: `876.ts`, `runtime.ts`, `transport.ts`, `request.ts`, `integration/types/customer.schema.ts`).
- Billing routes (`apps/billing-api/src/modules/customers/customers.routes.ts`): `GET/POST /customers`, `GET/PATCH/DELETE /customers/:customerId`, `GET/POST /customers/:customerId/contacts`, `GET/PATCH/DELETE /customers/:customerId/contacts/:contactId`.
- Entry: `createHostedProviders(selected)` must return `customers` when selected; update the package's capability list and its tests.

## Behaviour

- Map Billing `Customer` → contract `Customer` (`customerKind` → `kind`, `status` ACTIVE/ARCHIVED → lowercase). Filter list results to external customers (D05: pass the Billing `customerType` filter Invoice uses; check `apps/invoice` customer list for the exact parameter).
- `archive` calls the Billing operation Invoice uses to deactivate a customer (inspect `apps/invoice`); if Billing has none, omit `archive` and set `capabilities.archive = false`.
- Pass `idempotencyKey` through on create.
- Errors map to the contract's `Result` errors; never throw.

## Tests

Unit tests with a fake transport for mapping and errors; run the Phase 5 contract suite against the adapter with the fake. Do not change Billing.
