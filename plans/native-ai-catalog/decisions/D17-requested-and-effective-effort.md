# Requested and effective effort are both recorded

## Context

`ExecutionLaunchProvenance` (`apps/api/prisma/schema/delivery.prisma`) records what was requested at launch (`reasoningEffort`, `rawReasoningEffort`, `modelKey`, `rawModelIdentifier`). `Execution` records what the session reported (`reasoningEffort`, `rawReasoningEffort`, `reasoningCanonical`, `runtimeConfiguration`). Session identity on 2026-12-06 showed `reasoningEffort` with `source: observed`. Harnesses sometimes ignore or override a requested effort.

## Decision

- Reports group by the effective effort (`Execution.reasoningCanonical`). Where it is null, they fall back to the requested canonical effort from launch provenance, labelled "requested".
- The execution detail page shows both when they differ ("Requested high, ran medium").
- No new columns: both values exist.

## Rationale

Answers "which efforts do we actually use" while keeping launch intent visible.

## Consequences

Phase 12 (reports) and Phase 10 (execution detail).
