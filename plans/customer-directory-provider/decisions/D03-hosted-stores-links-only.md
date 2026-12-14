# Hosted Projects stores links only, never a customer copy

Status: accepted (proposed; owner 2026-12-14)

## Decision

With the `876` customers provider, Projects stores only its own relations (project links, engagements, contact access) by customer ID. Names and contacts are read from 876 Billing on demand; the `local_customers` tables stay empty. A hosted outage shows an error in the customer section; Projects never falls back to writing local customers.

## Consequences

No second editable copy and no sync to maintain. Lists that show customer names batch-read them (`lookupBillingCustomersMap` already does this) and must tolerate a failed lookup by showing the ID.
