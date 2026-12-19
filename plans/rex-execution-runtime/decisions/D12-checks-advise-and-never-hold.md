# Checks advise and never hold

## Context

Stale quota and memory readings refused or queued launches on free machines for about an hour; orchestrators then fought the launcher with `--force`.

## Decision

- Fact checks fail fast and name the fix: the model exists in the catalog (PROJ-989), the account is logged in on that machine (PROJ-976), the Brief exists.
- Estimates never block: quota and memory are returned as advice with the reading's age; a reading older than five minutes is labelled stale.
- The one hard stop is live available memory below the crash floor, read at that moment from `/proc/meminfo`. `--force` overrides it.
- Nothing is queued unless the orchestrator passes `--after`.
