# Sessions of sub-agents on a shared connection

## Summary

A sub-agent that shares its orchestrator's MCP connection can now update and end its own session, and a call without `session` no longer writes to the orchestrator while such a child is open. The MCP and command line typechecks pass. `eight76 check --changed` exits 1: its test failures pass on rerun, or also happen without this change (see Verification). Nothing was tried against a real API, and nothing is committed.

## Changes

- `update` accepts a direct child of the bound session, by the check `end` already used. A child this connection started or joined is still the quick answer. Another parent's session and a grandchild are refused.
- `update` and `end` without `session` answer `projects/session-required` while such a child is open, and change nothing. The message names the bound session and each open child with its title. The server says which children have ended, so one ended by a hook no longer counts.
- `setCurrentSession` forgets children only when the current session is cleared, not on each change to another session.
- `start` with a `parent`, and `projects_context` joining a Brief as a child, say in one line to send `session: <id>` with every later `update` and `end`.
- The `projects_session` description, its `session` field and the hook text for a sub-agent say the same.

## Changed files

- `mcp/src/agent-session-tools.ts`, `agent-session-tools.test.ts`
- `mcp/src/handlers.ts`, `gateway/session.ts`, `gateway/session.test.ts`, `__fixtures__/tool-surface.json`
- `cli/src/integration/hook-run.ts`
- `.changeset/sub-agent-sessions.md`

No text in `.agents` needed a change.

## How hooks sync todos

Hooks send todos to the API with an explicit session id, not through the MCP tool, so the new refusal does not reach them. The orchestrator's todos go to its own session and a sub-agent's go to the sub-agent's session. A sub-agent without a session sends nothing. No hook code changed for this.

## Verification

| Check | Result |
| --- | --- |
| `eight76 check --changed`, typecheck of `@876/projects-mcp` and `@876/agent-runtime` | Passed |
| `eight76 check --changed`, MCP tests (second run) | 1,180 passed, 3 failed, 3 expected failures |
| `eight76 check --changed`, command line tests (second run) | 1,421 passed, 19 failed, 1 skipped |
| MCP files that failed in either run, rerun with the worker variables unset and `--testTimeout=30000` | 18 files, 300 passed |
| `daemon/engine.test`, `daemon/__tests__/incident-replay`, with this change, `--maxWorkers=1` | 89 passed |
| `daemon/daemon.integration`, `engine-admission`, `runtimes/t3`, rerun | Passed |
| 5 tests in `integration/hook-lineage` and `integration/integration` | Fail, and fail the same way with the committed `hook-run.ts` |
| ESLint on the changed TypeScript files | No errors, one warning on `_children` that was there before |
| Prettier on the changed files | The same files are formatted or not as before; the unformatted ones were not reformatted |
| A real API, or a real sub-agent | Not run |

The machine's load average was 30 to 40 during the runs. The daemon failures changed from run to run.

The 5 hook tests are `leaves the recovery report to the daemon`, `forwards T3 thread attribution`, `observes agy PreInvocation`, `serializes simultaneous start hooks` and `starts the parent Claude Code session on SubagentStart`. They probably read the real process tree of the Claude worker that ran them; this was not confirmed.

## Deviations

- The older gateway test ended a parent with two open children without `session`. Requirement 2 now refuses that, so the test sends the parent's id.
- A child that ends without a session of its own on this connection is found by asking the server, one read for each child the connection still holds, only on a call without `session`.

## Left open

- An orchestrator with an open child must now send its own id on `update` and `end`.
- A child is guarded and updated only while its own parent is the bound session. After a move from session A to B, B cannot update A's child.
- For a Claude sub-agent, the `PreToolUse` hook replaces `session` with the id of the child the hook made. From reading the code, a sub-agent that also joins a Brief through `projects_context` then has two child sessions, and the joined one stays open until someone ends it. While it is open, the orchestrator has to send its own id. Not tried.
- A Brief join marks the child `connected`. If the MCP server restarts, the server check may then read that child as having its own process and refuse its `update`. Not tried.
