---
id: D02
status: proposed
date: 2026-11-16
decided-by: orchestrator (awaiting user)
---

# D02: Clean cut, no compatibility

## Status

Proposed (2026-11-16). Becomes accepted when the user approves the plan.

## Context

The user, 2026-11-16: "remember everything is still in dev so it will still all be v0, we're only changing how it works with no backwards compatibility." Agent-delegation D17 already set clean cuts and no "V2" naming.

## Decision

- Legacy tool names, `PROJECTS_MCP_PROFILE`, the six profiles, `forToolProfile` and the wrapper's `full` default are deleted in this branch.
- There's no legacy mode, no aliases and no deprecation window. Nothing is named v2, compact, next or new.
- Phase 1's temporary adapter exists only to prove equivalence and is deleted in Phase 3.

## Rationale

Pre-release software with one user. Compatibility layers double the surface we're trying to shrink.

## Alternatives considered

- *Opt-in compact interface beside legacy* (ChatGPT's proposal): keeps 229 tools alive and needs a second setting.

## Consequences

Workers running at install time would lose their tools: install only when the fleet is idle (runbook §9).
