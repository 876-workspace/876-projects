# Customers has its own permissions and entitlement

Status: accepted (proposed by the external review; owner 2026-12-14)

## Context

Today customer pages sit behind Billing: a hosted organization without Billing or Invoice access cannot manage customers. The roadmap standard (platform plan D06) separates entitlements per domain.

## Decision

The Customers module is gated only by its own entitlement and the permissions `customers.view`, `customers.create`, `customers.update` and `customers.archive`, enforced in the Projects API. No customer operation checks a Billing or Invoice entitlement. Quotes, invoices and billing projects on the customer page keep their own Billing checks and are hidden when absent (D06).

## Consequences

The 876 adapter calls Billing's customer API with Projects' service credentials; Billing must accept that for organizations without an Invoice subscription. The Phase 4 worker verifies this on dev and records it; if Billing refuses, the orchestrator files a Billing Issue before Phase 4 merges.
