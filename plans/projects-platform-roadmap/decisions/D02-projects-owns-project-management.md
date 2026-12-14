# Projects owns project management; supporting domains use provider contracts

Status: accepted (proposed by the external review and the orchestrator; owner 2026-12-14)

## Decision

Projects, issues, goals, cycles, plans, decisions, runs and agent records live in Projects. Customers, requests, Work, Time, Billing, storage and identity are reached through small provider contracts with a local implementation and, where hosted, an 876 adapter.

## Consequences

Moving a project-management domain into another service is out of scope. Each supporting domain plan follows D03.
