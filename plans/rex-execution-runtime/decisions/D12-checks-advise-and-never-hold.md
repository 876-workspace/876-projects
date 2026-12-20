# Checks advise and never hold

## Context

Stale quota and memory readings refused or queued launches on free machines for about an hour; orchestrators then fought the launcher with `--force`.

## Decision

- Fact checks fail fast and name the fix: the model exists in the catalog (PROJ-989), the account is logged in on that machine (PROJ-976), the Brief exists.
- Estimates never block: quota and memory are returned as advice with the reading's age; a reading older than five minutes is labelled stale.
- ~~The one hard stop is live available memory below the crash floor~~. Superseded by D17 (owner, 2026-12-20): live available memory below the crash floor is a warning, not a stop. Workers are protected by their OS-enforced limits (D06: systemd scope with `MemoryMax`, `OOMPolicy=continue`), never by a pre-launch refusal.
- Nothing is queued unless the orchestrator passes `--after`.
