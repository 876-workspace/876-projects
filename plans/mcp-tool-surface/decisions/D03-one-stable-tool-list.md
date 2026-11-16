---
id: D03
status: proposed
date: 2026-11-16
decided-by: orchestrator (awaiting user)
---

# D03: One stable tool list; authority per operation

## Status

Proposed (2026-11-16). Becomes accepted when the user approves the plan.

## Context

`session_start(role=orchestrator)` changes the tool list through `updateProfile`, and a 60 s feature poll sends `tools/list_changed`. The MCP 2026-07-28 spec says the list must not change as a side effect of other requests. Every change also invalidates the harness's prompt cache.

## Decision

- `tools/list` is identical for every principal, role and feature state for the life of the connection.
- Authority is resolved per call from the principal (delegation token grant, session role, service key) and enforced per operation through the existing `MCP_TOOL_POLICY` capability checks, `withToolAuthorization` and API permissions.
- `projects_describe` filters what it lists by the caller's authority. Dispatch re-checks every call. Feature toggles hide operations from `describe` and reject dispatch; they never change `tools/list`.

## Rationale

Visibility was standing in for authorization. The server already authorizes every operation, so the list can be constant.

## Alternatives considered

- *Per-role connections*: needs launcher changes and still varies across sessions.

## Consequences

`sendToolListChanged` is removed. Role switching affects authorization only.
