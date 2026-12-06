# Memory never holds a launch or a check

Status: accepted by the owner, 2026-12-05.

## Context

Launch admission and `eight76 heavy` wait while free memory is under a floor or memory pressure is at 20% or more. Idle agents hold the memory for hours, so the wait does not end. The owner doesn't recall approving this and wants no stalling.

## Decision

Memory never holds a worker launch or a heavy job. The daemon admits them when slots, dependencies, scope, claims and fair share allow. It may warn when a machine is short of memory. The kernel protects the orchestrator by ending workers first (their OOM score adjustment stays).

## Consequences

The hold reasons `INSUFFICIENT_MEMORY` and `MEMORY_PRESSURE` go, with their text in the board, the CLI and the fleet rules. A machine under memory pressure may kill a worker; the orchestrator relaunches it.
