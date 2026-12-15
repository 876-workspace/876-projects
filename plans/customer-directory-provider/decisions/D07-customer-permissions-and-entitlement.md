# Customers has its own permissions and entitlement

Status: accepted (proposed by the external review, owner 2026-12-14; revised 2026-12-15 to the permission catalog's action names)

## Context

The Customers router checks `projects.view` and `projects.edit` for everything. Hosted organizations without Invoice cannot manage customers because customers only came through Billing. The platform standard (platform D06) separates entitlements per domain.

## Decision

Add a `customers` permission module to `sdk/src/product/permissions.ts` with actions `view`, `create`, `edit`, `archive`. Customer directory routes (list, retrieve, create, update, archive, contacts) check these; engagements, agreements, requests and the other Customers-module routes keep `projects.view` and `projects.edit`. The Customers module is gated by its own `customers` module entitlement and `requiresCapabilities: ['customers']`. No customer operation checks a Billing or Invoice entitlement; quotes, invoices and billing projects keep their own Billing checks and are hidden when absent (D06).

## Consequences

The hosted adapter calls Billing's integration routes with Projects' service credential (scopes `billing.customers.read` and `billing.customers.write`, no Billing module check). Hosted roles need the new permissions: Phase 4 adds them to the hosted role grants and the release runs the Core access seed. Local roles get them through `defaultMemberPermissions()` and the local admin seed.
