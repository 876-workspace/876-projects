# Platform customers stay outside Projects

Status: accepted (proposed; owner 2026-12-14)

## Decision

Projects' Customers are the organization's own clients. Organizations that pay Efesto are Billing customers with a platform `customerType` and are never listed, created or edited by Projects. The `876` adapter filters to the organization's external customers, as Invoice does. Signing in never creates a customer.

## Consequences

Standalone installs have no notion of a platform customer at all.
