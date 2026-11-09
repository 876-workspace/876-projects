# D17 — Clean cuts in code; no destructive data changes

Status: accepted (standing user rules).

## Decision

- Pre-release (v0/v1): replace contracts outright; no compatibility shims, dual paths, deprecation periods or "V2" naming (user, 2026-11-08).
- Data safety is separate: never edit or delete historical migrations; schema changes in this run are additive; tables that become unused (`RunDispatchSupervisor`, `RunDispatchItem`, `RunDispatchAttempt`, `DelegationClaim`) stay until the user explicitly approves dropping them; no production reads, migrations or deploys.
- Workers never commit, push, switch branches, stash or reset; the orchestrator owns git and only commits when the user asks.
