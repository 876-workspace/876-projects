# Tasks for Claude Duet

One chat starts these as separate tasks, all at once. Each has its own branch, made from the newest `feature/dependable-agent-tools`, and its own pull request into it. The orchestrator may add rows; read the list again whenever a task ends.

| Phase | Work | Start | Branch | Brief |
| --- | --- | --- | --- | --- |
| 1 | Launches without a limit on workers | Now | `feature/dependable-agent-tools-01-worker-limit` | `01-launches-without-a-limit-on-workers.md` |
| 2 | Own session for every chat and sub-agent | Now | `feature/dependable-agent-tools-02-own-session` | `02-own-session-for-every-chat-and-sub-agent.md` |
| 3 | Tool calls with one meaning | Now | `feature/dependable-agent-tools-03-tool-calls` | `03-tool-calls-with-one-meaning.md` |
| 4 | Launches on another machine | Now | `feature/dependable-agent-tools-04-other-machine` | `04-launches-on-another-machine.md` |
| 5 | Reasons for failed workers | Now | `feature/dependable-agent-tools-05-failure-reasons` | `05-reasons-for-failed-workers.md` |
| 6 | Record check and to-do reminder | Now | `feature/dependable-agent-tools-06-record-check` | `06-record-check-and-to-do-reminder.md` |
| 7 | Finished agents folded away | Now | `feature/dependable-agent-tools-07-finished-agents` | `07-finished-agents-folded-away.md` |

If not all can run at once, take them in this order: 1, 2, 3, 5, 4, 6, 7.

## What several tasks touch

- `mcp/src/agent-session-tools.ts`: Phase 2 changes how a process finds its session and the path of a start with a parent. Phase 3 changes the schemas, the text of the refusals in `session.start`, and `session.update` and `session.end`. Keep to your part and do not move code.
- `apps/api/src/modules/agent-sessions/agent-session.service.ts`: Phase 2 changes the start with a parent, and Phase 3 only the stage.
- `cli/src/cli.ts`: Phase 4 changes `delegate`. Phase 6 adds one line that routes its hook.
- `sdk/src/work-lints.ts`: Phase 6 only.
- The orchestrator merges Phase 1 and Phase 2 first. Before you mark a pull request ready, take in the newest `feature/dependable-agent-tools`.
