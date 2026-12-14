# Customer references become provider-neutral customer IDs

Status: accepted (proposed; owner 2026-12-14)

## Context

Seven Customers-module tables and `finance.prisma` store `billing_customer_id`. With a customers provider the ID may come from the local table or from 876 Billing.

## Decision

Rename every `billingCustomerId` / `billing_customer_id` that refers to a customer to `customerId` / `customer_id`, in one migration, with matching API fields, SDK types and serializers. The value is an opaque ID from the configured customers provider. Pre-launch rule: no aliases or compatibility fields. `billingProjectId` stays, because it is a Billing record.

## Consequences

Existing hosted rows keep their values, which are 876 Billing customer IDs and remain valid under the `876` provider. Switching an install's customers provider later needs an explicit data migration, which is out of scope here; links whose ID the provider cannot find show the raw ID and a "Customer not found" state.
