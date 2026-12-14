# Customers is its own provider, separate from Billing

Status: accepted (proposed; owner 2026-12-14)

## Context

The Customers module reads customers through the Billing provider (`apps/api/src/modules/customers/billing.ts`). The local Billing provider deliberately keeps only invoice drafts, so standalone installs have no customers, and a Billing outage takes the customer page down.

## Decision

Add a `customers` provider with `local` and `876` implementations. The Customers module reads and writes customers and contacts only through it. Billing remains a separate provider for quotes, invoices and billing projects.

## Alternatives

- Add customers to the local Billing provider: ties customer management to a finance capability organizations may not enable.
- Connect to the 876 Billing database when hosted: couples schemas and bypasses Billing's rules.

## Consequences

A deployment can have customers without Billing. The `876` customers implementation calls the same Billing customer API, so hosted customers stay one record.
