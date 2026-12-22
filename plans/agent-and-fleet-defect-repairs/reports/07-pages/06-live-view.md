Target: new page. No existing page found for this subject.
Unit key: `concept:apps/api/live-view`. Kind: `concept`.
Summary: The tree of running orchestrators and workers, who sees machine details, and how to read it.

# The live view

The live view is a tree of the agents running now: each orchestrator with its running workers under it. Ended sessions, earlier attempts, plan steps and milestones are not in it.

## Read it

```sh
eight76 live [--team] [--machine <machineId>] [--json]
```

The same tree comes from `GET /v1/organizations/:organizationId/delivery/agent-sessions/live` (query parameters `scope` and `machine`), from `agentSessions.live` in the SDK and from the `session.live` operation of the MCP server.

By default it shows your own agents. `--team` shows everyone's in the Projects you can read. `--machine` keeps the orchestrators that have themselves or a worker on that machine.

## One row for each agent

An earlier copy of the same conversation, or a relaunch of the same work, is marked as replaced and left out. A replaced copy stays while a worker under it is still running. Workers that share a task, and a reviewer that follows an implementer on one Brief, are all kept: a worker that completed or is still working is not replaced by another one doing the same work.

## Who sees machine details

The machine, account and runtime of a row are shown to the person who owns the session, to organization owners and admins, and to service credentials. A service credential with no person sees every live agent's details.

The server reads up to 200 sessions before it narrows them to your own.

## Sources

- `sdk/src/live-view.ts`
- `apps/api/src/modules/agent-sessions/agent-session.controller.ts`
- `apps/api/src/modules/agent-sessions/agent-session.service.ts` (`live`, `list`)
- `apps/api/src/modules/agent-sessions/agent-session.mapper.ts` (`replacements`)
- `cli/src/live-command.ts`
- `mcp/src/agent-session-tools.ts`
