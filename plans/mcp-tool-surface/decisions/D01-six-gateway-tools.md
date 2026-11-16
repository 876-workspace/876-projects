---
id: D01
status: proposed
date: 2026-11-16
decided-by: orchestrator (awaiting user)
---

# D01: Six gateway tools over an operation registry

## Status

Proposed (2026-11-16). Becomes accepted when the user approves the plan.

## Context

The 876 MCP registers 229 tools (≈121K tokens of definitions measured by Claude Code). Harnesses without tool search (Codex, agy, opencode, Command Code) load all of them in every worker. Even the reduced `agent` profile is 59 tools (≈38K tokens).

## Decision

- The MCP exposes exactly six tools: `projects_context`, `projects_read`, `projects_write`, `projects_describe`, `projects_workflow`, `projects_session`. Their text is in `guidance/tools.json`.
- Every capability becomes an `Operation` in `mcp/src/operations/`. The gateway tools dispatch to operations by `resource` + `action` (or workflow `name`).
- Reads and writes are separate tools, so annotations (`readOnlyHint`, `destructiveHint`) and client confirmation stay meaningful.

## Rationale

The cost is in the number and size of schemas, not in the work. A registry keeps one handler and one authorization path per operation while the model sees a constant, small surface.

## Alternatives considered

- *Trim the existing profiles*: still 20–60 tools, and the session would still have to pick a profile.
- *One `execute` tool*: hides reads behind a destructive annotation and makes permission prompts meaningless.
- *Per-domain tools (issues, plans, runs…)*: ~15 tools and still grows with each domain.

## Consequences

All agent-facing text, guidance, docs and hooks that name old tools must be rewritten (Phase 4). Models must call `projects_describe` before unfamiliar writes; the first-failure error includes the schema to make that cheap.
