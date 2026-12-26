# Native to-do lists of every agent

Issue: PROJ-1444. Report: `reports/05-native-to-do-lists.md`

## Objective

An agent keeps its to-do list in its own harness, 876 syncs it without a call by the agent, and a card without a list says why. Follow D01 and `guidance/01-worker-rules.md`.

## Scope

- `cli/src/integration/hook-config.ts`
- `cli/src/integration/hook-todos.ts`
- `cli/src/integration/hook-run.ts`
- `cli/src/integration/setup.ts`
- `cli/src/integration/doctor.ts`
- `cli/src/daemon/launch/worker-prompt.ts`
- `sdk/src/agent-types.ts`
- `sdk/src/types/live-records.ts`
- `apps/api/src/modules/agent-sessions/live-record.mapper.ts`

## Today

- Claude Code 2.1.358 offers `TaskCreate` and `TaskUpdate` to Sonnet 5.6 only when `CLAUDE_CODE_ENABLE_TODO_TOOLS` is `1`. Checked on 2026-12-26: without it they are missing, and `CLAUDE_CODE_ENABLE_TASKS` changes nothing. A running session loads them as deferred tools when the setting is added.
- The hooks already sync `TodoWrite`, `TaskCreate`, `TaskUpdate`, `update_plan`, `update_steps` and `todowrite`. An orchestrator's native list of five items reached the live view that way.
- The variable was added by hand to `settings.json` of five Claude accounts on both machines.
- `todoWithSession` in `sdk/src/agent-types.ts` tells a Claude worker to send its list with `projects_session`, because it had no native tool.
- `todoReminderText` in `hook-run.ts` reminds only a launched worker.

## Requirements

1. `eight76 setup` writes the variable into the `env` of each Claude settings file it manages and keeps every other key. `eight76 doctor` reports an account without it. A launch sets it for Claude Code too, so that it does not depend on the settings file.
2. The launch prompt of a Claude worker names the native tools first, says that they may need loading, and gives `projects_session` only as the way out when they are missing. A list goes out once, not both ways.
3. The reminder covers root sessions and launched workers. A root session gets it after 15 minutes of tool use without a list, or with an old one, at most once every 15 minutes. A session that only answers questions, with fewer than ten tool uses, never gets it. Sub-agents stay without it.
4. The reminder names the native tool when the session has used it, or when the variable is set.
5. A session that resumes keeps the list it had. After a compaction the next native update must not replace the stored list with one item. Read `applyTaskTool` for how tasks without a known id are placed.
6. The live record says why there is no list, with one field `todo_state`:

| Value | When |
| --- | --- |
| `synced` | A list was received |
| `none` | The harness has a to-do tool and no list was received |
| `unsupported` | The harness has none, by the table that `hook-config.ts` already implies |

An old list is not a state: `updated_at` of the newest to-do says it. Do not add a "failed" value, because the server cannot see a failed hook.

7. No change to how a card looks. The owner designs that.

## Cases to test

| Case | Result |
| --- | --- |
| Settings file with other `env` keys | Kept, variable added, second run changes nothing |
| Root session, 20 minutes and 30 tool uses, no list | One reminder |
| Root session, 20 minutes and 3 tool uses | None |
| Resume, then `TaskUpdate` of a known task | Whole list kept |
| Codex, Claude Code and a harness without a tool, no list | `none`, `none`, `unsupported` |

## Verification

The changed tests, and the typechecks of `cli`, `sdk` and `apps/api`.
