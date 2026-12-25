# Why worker todos stay on the first item

Checked on 2026-12-25 against `feature/low-friction-agent-launches` at `06f710837` and the installed Claude Code 2.1.358.

## Question

A Claude worker with 53 changed files showed its first todo for over two hours. Is the todo lost on the way, or never sent?

## Findings

**It is never sent.** The worker has no todo tool, and the prompt tells it that one exists.

1. `SHARED_AGENT_LINES.todo` (`sdk/src/agent-types.ts:161`) tells every worker: "Keep your plan in your harness's native todo tool (TodoWrite, ...) as you go; hooks sync it to 876."
2. `claude -p` offers no such tool. The first line of a worker's log lists its tools. In 11 of 11 logs on this machine (Claude Code 2.1.347, 2.1.352, 2.1.353 and 2.1.358) there is no `TodoWrite`, `TaskCreate` or `TaskUpdate`. `Task` in those lists is the sub-agent tool.
3. So the hook for `TodoWrite|TaskCreate|TaskUpdate` (`cli/src/integration/hook-config.ts:49`) has nothing to react to. The plan reaches 876 only when the worker calls `projects_session` with `tasks`.
4. Transcripts of the last four days show what workers do then: they send the list once or a few times and stop. Examples of `projects_session` updates with `tasks` against all tool calls: 3 of 649, 1 of 397, 6 of 222, 2 of 54. Only two sessions used `TodoWrite`, both on 2026-12-21.
5. Live data on 2026-12-25 at 11:31 UTC, over 2.5 hours after its start: the worker of the report has 8 todos, the first in progress and 0 done. The other Claude agents show 0 of 7 and 1 of 6.

**The server is not the cause.** `replaceTasks` (`agent-session.service.ts:383`) stores each list it gets, and `currentTaskOf` (`agent-session.mapper.ts:743`) returns the todo in progress.

**Codex has a second, smaller defect.** `mapTodoItems` (`cli/src/daemon/taps/codex-stream.ts:112`) reads `completed: true` or a `status`. A `todo_list` item of `codex exec --json` that has only `text` and `completed` becomes `completed` or `pending`, never `in_progress`. `currentTaskOf` then returns null and the row shows no current todo.

## Uncertain

- The program contains the names `CLAUDE_CODE_ENABLE_TODO_TOOLS` and `CLAUDE_CODE_ENABLE_TASKS`. They suggest that the tools can be switched on for `claude -p`. This was not tried: the assignment allowed no launches. Phase 1 describes the check.
- One Codex worker did show a todo in progress. It may have sent it with `projects_session`. The recorded stream in the Codex tests settles which fields the item has.
