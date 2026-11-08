# D02 — Two first-class delegation paths with identical records

Status: accepted (2026-11-08).

## Context

The user does not want to rely on the AI to remember launch, liveness and recovery duties ("we removed a lot of the responsibilities from the AI and put them on the launcher"), but also wants native launches (`codex exec`, Claude's Agent tool, T3's `delegate_task`) to work without a wrapper.

## Decision

- **Managed**: `delegate` (MCP) / `eight76 delegate` (CLI) asks the API for a Brief + child Execution and asks the local daemon to preflight, route, launch, supervise and report.
- **Observed**: any native launch; the child attaches through context (D03); the daemon watches it if running.

Both produce the same records: Brief, child Execution with `parentExecutionId`, runtime binding, reports, notices.

## Why

Managed delegation keeps operational burden off the model (weak models included). Observed delegation keeps 876 compatible with every harness and runtime and removes the single mandatory path.

## Consequences

- `delegate` mirrors T3 Code's `delegate_task` field names (D15).
- If the daemon is unavailable, `delegate` still creates the records and returns a native command carrying the context, so the observed path takes over.
