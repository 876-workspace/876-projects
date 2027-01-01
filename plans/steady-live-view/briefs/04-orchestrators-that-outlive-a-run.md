# Orchestrators that keep their place

## Objective

An orchestrator stays on its own Issue when it launches workers for others, outlives the Runs it delivers, and finds itself in its own live list.

## Scope

- `apps/api/src/modules/delivery/delivery.execution-sweep.ts` and the launch path in `delivery.execution-service.ts`
- `apps/api/src/modules/agent-sessions`: service, takeover, lineage, owner, `live-record.*`
- `mcp/src/gateway/read.ts`, only the description of the actions

## Current code

- `endClosedRunExecutions` ends every open execution of a closed Run with "The run closed while this was still open." It makes no difference between a worker and a top-level session. Seen: an orchestrator ended seconds after one of its Runs was finalized, worked on for 50 minutes without being listed, and its next launch was refused with "Launcher session has ended".
- Before that, it was listed under the Issue and name of the worker it had launched last. So a launch with `--issue` moves the launcher. Trace where.
- `session.live` with its default scope `mine` returns nothing for an orchestrator whose session has no user. All three orchestrators seen had `user: null`.
- `projects_read` names only get, list, search and history as actions, though `live` works.

## Target design

1. A launch never changes the Run, Issue or title of the launcher. Only the launcher itself does that, with `projects_session` or a claim.
2. Closing a Run follows `decisions/D02-orchestrator-when-its-run-closes.md`:

| Session on the closed Run | Result |
| --- | --- |
| Top level, process alive or active in the last 15 minutes | Moves to the standing Run without an Issue |
| Top level, quiet for longer | Ends, as today |
| Worker, or queued launch | Ends, as today |

   Use the existing path that moves a session, under the same lock. Do not write a second one.
3. A session gets its user when it starts: from the credential, else from the account its machine is registered for. If neither is known, `mine` of an agent also lists the session that asks, and what runs under it.
4. The description of `projects_read` names every action it accepts.

## Tests to write

- Each row of the table, in a database test. After the move a launch with that parent is accepted, and the live list still has the orchestrator.
- A launch for another Issue leaves the launcher's Run, Issue and title as they were.
- `mine` lists the caller's own running session, and none of another person.

## Checks

The typecheck of each changed package, ESLint on the changed files, and the tests named here. Write real numbers in the report, also of failures.
