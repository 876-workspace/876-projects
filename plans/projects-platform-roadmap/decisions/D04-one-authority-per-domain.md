# One authoritative source per domain and tenant, no cross-service database access

Status: accepted (proposed by the external review and the orchestrator; owner 2026-12-14)

## Decision

For each domain and tenant exactly one implementation holds the records: the local tables standalone, the owning 876 service when hosted (today 876 Billing for customers). Projects stores only its own relations to them. Projects never reads or writes another service's database.

## Consequences

Hosted Projects keeps no editable copy of customers, requests, tasks or time. Read caches, if added, are labelled as derived and never edited.
