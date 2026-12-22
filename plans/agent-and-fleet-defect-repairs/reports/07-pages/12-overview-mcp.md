Target: software overview page of `mcp` (create it, or update it if the documentation check finds one).
Unit key: `overview:mcp/overview`. Kind: `overview`.
Summary: The MCP server that gives agents six tools over 876 Projects records and workflows.

# 876 Projects MCP server

## In plain words

`@876/projects-mcp` lets an agent work with 876 Projects from inside its harness.

## Who uses it

Agents in Claude Code, Codex and Muse Code.

## What it does

It offers six tools: `projects_context`, `projects_read`, `projects_write`, `projects_describe`, `projects_workflow` and `projects_session`. Behind them are operations such as `session.live` and `plan.import`.

## What it is made of

These are the main parts. It is not a full list.

| Part                         | Role                                                     |
| ---------------------------- | -------------------------------------------------------- |
| `src/gateway/`               | The six tools: context fitting, record reads and writes  |
| `src/operations/catalog.ts`  | The operations and the parameter each one takes a ref in |
| `src/agent-session-tools.ts` | Session operations, including the live view              |
| `src/plan-import-tools.ts`   | Plan import                                              |
| `src/fleet.ts`               | The fleet text                                           |

## What it depends on

`@876/projects` for the API client and contracts, and `@876/agent-runtime`.

## Sources

- `mcp/package.json`
- `mcp/src/gateway/`
- `mcp/src/operations/catalog.ts`
