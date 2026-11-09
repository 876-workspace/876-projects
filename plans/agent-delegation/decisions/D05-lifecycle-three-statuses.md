# D05 — Process status, work result and review status are separate

Status: accepted (2026-11-08).

## Context

A session was shown "live" before its worker connected; a clean process exit was mistaken for finished work; dead workers looked alive for up to an hour.

## Decision

- **Process status** on `ExecutionRuntimeBinding` (`runtimeStatus`, `exitCode`, `terminationReason`, new `pid`, `hostId`, `heartbeatAt`), written only by the process owner: `pending → starting → connected → running → exited | lost | startup_failed | cancelled`. `authority`: `projects` (daemon launched it), `observed` (daemon watches it), `external` (T3 or another runtime).
- **Work result**: the worker's Execution Report; otherwise a synthetic recovery report (D06).
- **Review status**: existing `accepted*` fields, set by orchestrator or user.

`connected` only from the child's own MCP attach or first hook event. Not connecting within the startup window (240 s) produces a notice, not a kill; exiting unconnected is `startup_failed`.

Derived session state: binding terminal → `ended`; non-terminal with `heartbeatAt` older than 180 s → `stalled` ("process not confirmed"); otherwise existing activity rules. Reconciliation: non-terminal binding with `heartbeatAt` older than 10 min → `lost`, execution finalized `failed`, server recovery report, `child.lost` notice. The one-hour activity auto-end remains only for executions without a binding.

## Why

Each fact has one writer, and the UI and orchestrator can trust process state within seconds when the daemon runs, and within 10 minutes when it does not.
