# Provider changes need explicit data migration

Status: accepted (proposed by the external review and the orchestrator; owner 2026-12-14)

## Decision

Changing a deployment's provider for a domain that already has data requires an explicit migration command or a documented procedure. Projects detects references the new provider cannot resolve and shows them as missing rather than failing silently.

## Consequences

Each domain plan states its migration path, even if the first version is a documented manual procedure.
