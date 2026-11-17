---
id: D06
status: accepted
date: 2026-11-16
decided-by: user
---

# D06: Operator operations move to the CLI

## Status

Accepted (user, 2026-11-16: "yes all decisions accepted").

## Context

Some tools are operator actions an agent should never take on its own, and they carry large schemas: `access_grant`, `agent_routing_config`, `development_policy_update`, `deployment_rollback`, `repositories_create/update`, `project_create`, `label_create`, `ai_catalog_*`, `usage_summary`, `fleet_status`, `runtime_capabilities_get`.

## Decision

- These operations get `route: 'cli'` in the registry and an `eight76` subcommand (where one doesn't exist yet). The MCP rejects them with the operator-only message (`guidance/agent-text.md` §5), naming the command.
- Phase 0 confirms the list. Any operation a worker brief or guidance requires an agent to call stays on MCP.

## Rationale

The smallest surface is the one agents don't need. Operator actions are rare and need a person anyway.

## Alternatives considered

- *Hide behind `confirm`*: still advertised and still tempting.

## Consequences

`eight76` grows a few subcommands (Phase 3).

## Amendment (2026-11-16)

`access_grant` stays on MCP as the write operation `access_request.grant` (user accepted the Phase 0a finding): seeded orchestrator guidance and an API notice tell agents to call it. The other 18 `route=cli` rows move to `eight76` as decided above.
