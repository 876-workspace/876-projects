# Sessions of sub-agents on a shared connection

Issue: PROJ-158. Report: `../reports/11-sub-agent-sessions.md`

## Objective

A sub-agent that shares its orchestrator's MCP connection keeps its own session: it can update and end it, and cannot change the orchestrator's by accident. The owner then sees the sub-agent's own todos in the live view.

You run on powerhouse in `/root/wt/lv-11`. Read `../guidance/02-worker-setup.md`.

## What happens today

All of it is in `mcp/src/agent-session-tools.ts`.

- `session.update` and `session.end` use `a.session ?? boundSession`. A sub-agent that sends no `session` writes to the orchestrator, and replaces its todo list.
- With a `session`, an update is allowed only for a child in `ownedChildSessions`. That map lives in memory, and `setCurrentSession` empties it (`pruneOwnedForParent`) when the current session changes. A child that `start` returned minutes ago is then refused with `auth/forbidden-capability`. Seen on 2026-12-26 with `agex_01a2b2703d49725e99d5195daa366481`.
- `session.end` already asks the server through `isEndableDirectChild`. `session.update` does not.

## Scope

- `mcp/src`
- `cli/src/integration`, only for the text that tells agents how to use the tool
- `.agents`, only for the same text
- `.changeset`

## Requirements

1. `update` accepts the id of a direct child of the bound session that has no live process of its own, by the check that `end` uses. Keep the memory map as the quick answer. Someone else's session, and a grandchild, are still refused.
2. Once this connection has started or joined a child that has not ended, `update` and `end` without `session` change nothing and answer an error. The error gives the id of the bound session and of each open child with its title, and says to send `session`. Without open children nothing changes: a call without `session` works as now.
3. A worker started by `eight76` with its own process and `PROJECTS_EXECUTION_ID` is not affected, unless it starts a child itself.
4. The answer of `start` with a `parent`, and of `projects_context` when it joins a Brief as a child, says in one line that `session: <id>` must be sent with every later call.
5. The gateway tool `projects_session` and its description say the same. Find out how hooks sync todos: they must keep writing to the session of the harness that runs them, and never to a child.
6. A child that ended, by either side, no longer counts as open.

## Verification

Tests on the public tool: a child started on the connection updates its own session after the current session changed; a call without `session` leaves the parent's tasks as they were and names both ids; after the child ended the same call works; a session of another parent is refused. Run the changed test files, the session tests in `mcp/src` and the typecheck of `mcp` and `cli`.
