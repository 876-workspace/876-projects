# No silent fallback to local writes during remote outages

Status: accepted (proposed by the external review and the orchestrator; owner 2026-12-14)

## Decision

When a hosted provider is unavailable, Projects reports the failure in the affected section and refuses writes to that domain. It never writes to local tables as a substitute.

## Consequences

Outages are visible but never create competing records.
