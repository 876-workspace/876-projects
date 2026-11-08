# D09 — Lineage (who launched whom) is separate from Run membership

Status: accepted (2026-11-08). Amends the domain rule "Children share the parent Run" (AGENTS.md, `docs/projects/domain-model.md`).

## Context

The editions initiative spans a Community Run and a Cloud Run; the orchestrator held one execution and could not delegate to the second Run (`projects/execution-parent-run-mismatch`, `delivery.execution-service.ts:185`), so Phase 11 ran untracked.

## Decision

`parentExecutionId` records lineage only. A child's Run is its Brief's Run, else its parent's Run. `resolveDelegationDepth` keeps the cycle check and depth bound and drops the same-Run check. The error code `projects/execution-parent-run-mismatch` is removed.

## Consequences

- AGENTS.md line "Children share the parent Run" becomes "Children default to the parent Run; a Brief in another Run places the child there" (Phase 07 updates AGENTS.md and docs).
- Run rollups count executions by `runId`; orchestration trees follow `parentExecutionId` across Runs.
