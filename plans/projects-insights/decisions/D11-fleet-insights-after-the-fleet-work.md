# Fleet and execution insights start after the fleet work merges

## Decision

Phase 15 starts only after `feat/delegation-service-defaults` (PROJ-281, PROJ-301 and their Goal) is merged to `main`. It reads reconciled runtime state (the server's execution and machine records after reconciliation), never a session's claimed status alone. Quotas stay per account and per window; nothing averages them.

## Rationale

The fleet orchestrator owns those pages and modules, and its changes take precedence.
