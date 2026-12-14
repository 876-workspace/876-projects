# Provider capabilities decide optional functionality, and failures stay isolated

Status: accepted (proposed by the external review and the orchestrator; owner 2026-12-14)

## Decision

Optional features render only when the configured provider advertises them. Unsupported hides the feature, disabled shows settings guidance, unavailable shows a recoverable error in that section only, unauthorized enforces permissions. One optional service failing never disables unrelated functionality.

## Consequences

Pages load independent sections separately, with their own error boundaries.
