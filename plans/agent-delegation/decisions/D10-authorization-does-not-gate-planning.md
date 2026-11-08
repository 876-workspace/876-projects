# D10 — Authorization records no longer gate planning and tracking writes

Status: accepted (2026-11-08).

## Context

`mcp/src/work-authorization.ts:12-21` requires an `implement`/`fix` grant on the Issue for `runs_create/update`, `run_tasks_create/update`, `run_steps_create/update` and `execution_create` (non-planner roles). When the user asked only to plan, the orchestrator had to request an implement grant and then record a free-text prohibition on launching, tracked by exact string.

## Decision

- Remove the `IMPLEMENT` requirement from runs, run tasks, run steps and `execution_create` (all roles). Brief creation stays ungated.
- Keep `verification_create/update` (`verify`) and `github_merge` (`merge`) gates unchanged (out of scope).
- Authorization records remain provenance (who allowed what, evidence quote) and prohibitions agents must honour. Launches are not server-gated; the user's instructions to the orchestrator are binding.
- API-side `checkWorkAuthorizationEligibility` (`sdk/src/work-structure.ts`) keeps its meaning for the remaining gates; the `requiresRun` path must not block attaching sessions.

## Why

Creating records is not a side effect that needs consent; launching paid workers and merging are, and those are governed by the user's direct instructions and existing gates.
