# Sample files of the agent tools

The form was read from real sessions on hz-main and powerhouse on 2027-01-02. All text and ids are invented, and fields that no source needs are left out.

| Tool | Files | Settled | Open |
| --- | --- | --- | --- |
| Claude Code | `claude/` | List, activity, model | Nothing |
| Grok | `grok/` | The list is an object by name, and its order equals the last `plan` in `updates.jsonl` in all four sessions that hold both. `tool_started` holds only the name of the tool | `method` and the form of `ts` were not read; do not depend on them |
| opencode 1.19 | `opencode/todo.sql` | The table exists on both machines. Statuses seen: `pending`, `in_progress`, `completed`, `cancelled` | Whether version 2 keeps the table. Treat a missing one as absent |
| Antigravity | `antigravity/` | In 121 calls of one account, `steps` was always text that holds a JSON list of `{ title, status }`. Statuses seen: `pending`, `in_progress`, `done`, `failed` | The stream and the hook, and a list that is not text |
| Codex | `../../taps/__fixtures__/codex-exec.jsonl` has `todo_list` of a worker | The stream | Whether the session file of a chat holds the plan. The two newest files that name `update_plan` only mention it in text. Build the way through the `PostToolUse` hook |

`failed` has no equal in `ReportedTodo`. Show such a step as `pending`, not as `done`, and not as an unreadable list.
