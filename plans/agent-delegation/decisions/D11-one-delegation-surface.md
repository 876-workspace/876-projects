# D11 — One delegation surface; the six old mechanisms are removed

Status: accepted (2026-11-08).

## Context

Delegation could start through `eight76 agent run`, `worker_delegate`, `delegation_prepare` + `delegation_bind`, `execution_delegate`, `dispatch_enqueue`/`dispatch_start`, or hook-observed subagents. Guidance had to describe all of them; agents chose wrong; failures differed per path.

## Decision

Agent-facing surface after Phase 08:

- Orchestrator: `delegate`, `delegation_status`, `delegation_wait`, `delegation_cancel` (MCP); `eight76 delegate|wait|children|cancel` (CLI); or any native launch (observed path).
- Worker: `brief_context` (join), `session_update`, `execution_report_submit`, `session_end`, `access_request`.

Removed: `eight76 agent run|dispatch|__supervise`, `worker_delegate`, `delegation_prepare`, `delegation_bind`, `delegation_runtime_update`, `execution_delegate`, `dispatch_config|enqueue|list|retry|start`, `delegation_token_create|revoke`, `orchestration_status` (replaced by `delegation_status`) (MCP tools) and the API routes used only by them. Server endpoints the daemon uses stay (execution create/update, delegation token issuance, runtime-binding, runtime-update).

## Why

Pre-release (D17): replace, don't layer. A small surface is what lets less capable models delegate correctly.
