# Shared business rules are extracted incrementally

Status: accepted (proposed by the external review and the orchestrator; owner 2026-12-14)

## Decision

Provider contracts remove duplicated application code and coupling, not duplicated business rules. Shared types and schemas come first; validation and business rules move into shared domain packages only once a contract is stable and the duplication is real. Extraction never blocks a domain's first delivery.

## Consequences

Local implementations stay deliberately small (D03 minimum) to limit duplicated rules until extraction.
