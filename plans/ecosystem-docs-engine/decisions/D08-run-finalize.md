---
id: D08
status: accepted
date: 2026-11-18
---

# D08: One finalize step ends every run

## Context

Cleanup (imports, decisions, worktrees, stopping workers) is a checklist agents forget on both machines.

## Decision

`eight76 run finalize --run <id>` and workflow `run.finalize`: final plan.import, decisions, link commits and PRs with their real state, docs.check, stop child executions this run launched, remove clean worktrees and temp files registered to this run, then write a `cleanup_receipt` on the Run (steps, remaining resources, recovery). Idempotent and retryable; never touches resources another run owns or worktrees with uncommitted changes.

## Why

A tool does it the same way for every harness and orchestrator.

## Rejected

More guidance text (already ignored).

## Consequences

Phase 2.
