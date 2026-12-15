# Hosted contacts use new Billing integration routes

Status: accepted (orchestrator, 2026-12-15)

## Context

Billing's contact routes are tenant routes that need a signed-in user's token (`/customers/:customerId/contacts`). Projects' background work (renewals, triage, contact sessions) has no user token, and D07 requires that customer operations not depend on the person's Billing access.

## Decision

Phase 4 adds contact routes to Billing's integration surface, mirroring the tenant routes and calling the same service functions:

| Method and path under `/integrations/organizations/:organizationId/customers` | Scope |
| --- | --- |
| `GET /:customerId/contacts` | `billing.customers.read` |
| `POST /:customerId/contacts` | `billing.customers.write` |
| `PATCH /:customerId/contacts/:contactId` | `billing.customers.write` |
| `DELETE /:customerId/contacts/:contactId` | `billing.customers.write` |

The hosted adapter uses only integration routes with the service credential.

## Alternatives considered

- Forward the user's token to tenant routes: fails for background work and ties customer access to Billing permissions.
- Hosted contacts read-only from `primaryContact`: loses contact management for hosted organizations.

## Consequences

One Billing change in the 876 repository, inside Phase 4, reviewed as Billing code (Billing owns customers).
