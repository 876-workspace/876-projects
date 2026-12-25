# Compact live view

Issue: PROJ-1086 · Report: `plans/live-agent-list/reports/02-compact-live-view.md`

## Objective

One projection returns each running orchestrator with its running workers under it. The API, the command line tool and MCP all return it.

## Scope

`sdk/src/live-view.ts`, the agent session resource and types in `sdk/`, `apps/api/src/modules/agent-sessions/`, `cli/src/live-command.ts`, `cli/src/cli.ts`, `mcp/src/agent-session-tools.ts` and the MCP operation catalog and policies.

## Requirements

- [ ] Phase 1's changes are in this worktree. Build on them.
- [ ] Reuse `sdk/src/live-view.ts`, `cli/src/live-command.ts` and their tests from `git show origin/fix/proj-1086-live-view-as-a-compact-orchest`. Rewrite the service wiring for the current code.
- [ ] Remove the `replacedBy` check from the projection. Sessions have no such field.
- [ ] Surfaces:

| Surface | Shape |
| --- | --- |
| API | `GET /v1/organizations/:org/delivery/agent-sessions/live?scope=mine\|team&machine=<id>`, answering `{ object: "list", data }`. Register it before the route with a session id |
| SDK | `agentSessions.live(org, { scope, machine })` |
| CLI | `eight76 live [--team] [--machine <id>] [--json]` |
| MCP | `session.live` with `team` and `machine`, compact text |

- [ ] Row: Execution id, role, Issue key, title, harness, model, effort, state, started at, last heartbeat and who started it. Workers add parent id and Brief. No ended session, attempt, step or milestone.
- [ ] Access:

| Viewer | Scope `mine` | Scope `team` | Machine, account and runtime |
| --- | --- | --- | --- |
| Member | Own orchestrators and their workers | Every running agent in readable Projects | Own agents only |
| Owner or admin | Own orchestrators and their workers | Every running agent in readable Projects | All rows |
| Service credential | All | All | All rows |

- [ ] An agent with no recorded owner is not the viewer's own: a member doesn't see it in `mine`, and gets no machine, account or runtime for it in `team`. The old branch does the opposite. Test this.
- [ ] The API removes the hidden fields. Test the API answer, not only the projection.
- [ ] Apply the readable Projects limit as `list` does.
- [ ] If `list` cuts off at a limit, running agents must not be lost behind ended ones. Read how `list` orders and limits, and test it.

## Constraints

- No change to the web live view's look. If its adapter can read the projection without a visual change, do that. If not, say why in the report.
- Follow `AGENTS.md`. No compatibility aliases and no version fields.
- Don't commit, push or start other agents. Leave the changes in the worktree.

## Verification

Run these at the same time:

- `pnpm --filter @876/projects exec vitest run src/live-view.test.ts`
- `pnpm --filter @876/projects-api exec vitest run src/modules/agent-sessions/`
- The CLI tests for `live-command`
- The MCP tests for agent sessions, the operation catalog and tool policies

Then type check the SDK, API, CLI and MCP one at a time, the API with 8 GB. Report each result as seen, and compare any failure with the launches branch.

## Deliverables

The uncommitted change and the report.
