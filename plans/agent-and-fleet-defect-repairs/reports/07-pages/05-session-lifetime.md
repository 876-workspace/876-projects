Target: new page. The existing page "Why a session ended" (`unit-36ef75b0ecfa4e87927157c77343bbe5`) is related but its text could not be read, so check it for statements this page contradicts.
Unit key: `concept:apps/api/session-lifetime`. Kind: `concept`.
Summary: What keeps an agent session open, when it is ended as lost and when it reopens.

# How long a session lives

## Activity

Every authorized call that names a session, or carries a worker's token, counts as activity for that session. It is written at most once a minute. A session that is working through 876 tools therefore stays open.

## When a session is ended for silence

| Situation                                                                  | Ended after | Recorded as |
| -------------------------------------------------------------------------- | ----------- | ----------- |
| No live process and no activity                                            | 15 minutes  | lost        |
| A managed process whose heartbeat stopped, and no activity                 | 10 minutes  | lost        |
| A session with no process record that is a root, or whose parent has ended | 1 hour      | auto-ended  |
| A sub-agent with no process record whose parent is still open              | 3 hours     | auto-ended  |

An orchestrator with an open child is not ended by the 15 minute rule.

## Reopening

A session ended as lost reopens when it calls again, or when the same conversation starts a session again. It stays ended if its Run is closed, if its parent ended on purpose or if it filed a final report. Only the newest session of a conversation can reopen this way. A session recorded as auto-ended does not reopen.

After a resume, restart or compaction, the hook binds the conversation to its newest open session. An agent may end an earlier session of its own conversation, but never another conversation's. A delegated worker's token covers only its own session.

## Which Issue a session is on

A session started by a hook names no Issue. A session whose parent is not registered starts on the standing Issue. The live board shows these as having no Issue yet.

## Sources

- `apps/api/src/modules/agent-sessions/agent-session.activity.ts`
- `apps/api/src/modules/agent-sessions/agent-session.repository.ts` (`touch`, `reconcile`, `resumeLostByNativeRef`)
- `apps/api/src/modules/agent-sessions/agent-session.service.ts`
- `apps/api/src/modules/delivery/delivery.execution-sweep.ts` (`endOrphanExecutions`, `resumeLostExecution`)
- `cli/src/integration/hook-run.ts`
- `mcp/src/agent-session-tools.ts`
