# Customers are the organization's own clients, scoped by tenant

Status: accepted (revised 2026-12-15; replaces "Platform customers stay outside Projects")

## Context

The first version asked the hosted adapter to filter to external customers by `customerType`. Billing's `customerType` values are `EXTERNAL`, `CORE_USER` and `CORE_ORGANIZATION` (`packages/billing/src/types/customer.schema.ts:46-52` in 876): they say whether a customer is linked to an 876 identity, not whether it is a platform customer. Customers that pay Efesto live in Efesto's own Billing tenant, which no other organization can list.

## Decision

Projects lists every customer in the organization's tenant, whatever its `customerType`; the tenant scope of Billing's integration routes already excludes platform customers. The adapter passes no type filter. Projects never creates `CORE_USER` or `CORE_ORGANIZATION` customers; it creates `EXTERNAL` only. Signing in never creates a customer.

## Consequences

Standalone installs have no notion of customer type. If a hosted organization's own clients are 876 users, they still appear.
