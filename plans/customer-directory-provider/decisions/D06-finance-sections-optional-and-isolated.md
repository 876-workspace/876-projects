# Finance and request sections are optional and isolated

Status: accepted (proposed; owner 2026-12-14)

## Decision

Quotes, invoices, balances, billing projects and CRM requests on customer pages render only when the configured provider exposes them, each loaded separately with its own error state. "Unsupported" hides the section; "unavailable" shows a recoverable message in that section only.

## Consequences

The customer directory works with Billing off or down. Each finance call keeps its own error code (`projects/billing-unavailable` stays, scoped to its section).
