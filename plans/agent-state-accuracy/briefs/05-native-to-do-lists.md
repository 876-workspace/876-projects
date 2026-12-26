# Native to-do lists of every agent

Issue: PROJ-1444. Report: `reports/05-native-to-do-lists.md`

## Objective

An agent keeps its to-do list in its own harness, 876 syncs it without a call by the agent, and a card without a list says why. Follow D01 and `guidance/01-worker-rules.md`.

## Scope

- `cli/src/integration/hook-config.ts`
- `cli/src/integration/hook-todos.ts`
- `cli/src/integration/hook-run.ts`
- `cli/src/integration/setup.ts`
- `cli/src/daemon/taps/claude-transcript.ts`
- `cli/src/integration/doctor.ts`
- `cli/src/daemon/launch/worker-prompt.ts`
- `sdk/src/agent-types.ts`
- `sdk/src/types/live-records.ts`
- `apps/api/src/modules/agent-sessions/live-record.mapper.ts`

## Today

Checked on 2026-12-26 with seven running workers. None had a list in its hook state, and only two showed one, which they had sent by hand.

- **The tools were hidden.** Claude Code offers `TaskCreate` and `TaskUpdate` to Sonnet 5.6 only when `CLAUDE_CODE_ENABLE_TODO_TOOLS` is `1`. `CLAUDE_CODE_ENABLE_TASKS` changes nothing. The variable was added by hand to `settings.json` of five accounts on both machines.
- **The transcript reader loses the lists of workers.** A launched worker is `tapped` by `transcript`, so `hook-run.ts` (near line 2077) drops its own `tool` events. The reader in `cli/src/daemon/taps/claude-transcript.ts` (lines 300 to 350) sends the event when the call starts, with `toolResponse: undefined`. `applyTaskTool` needs the id from the answer of `TaskCreate`, so it returns null and the task is lost. Later updates then name an unknown task.
- **The hooks of accounts 2 to 5 were old.** `eight76 setup` writes only `~/.claude` and ignores `CLAUDE_CONFIG_DIR`. The reminder and activity hooks were missing on four of five accounts on each machine, and claude2 on powerhouse had no hooks at all. They were added by hand.
- **The prompt asks for the wrong thing.** `todoWithSession` in `sdk/src/agent-types.ts` tells a Claude worker to send its list with `projects_session`.
- `todoReminderText` in `hook-run.ts` reminds only a launched worker, so an orchestrator is never reminded.

## Requirements

1. The transcript reader forwards `TaskCreate` and `TaskUpdate` when their result is there, with the answer, once each. A list survives a restart of the daemon: reading the transcript again builds the same list. Lists of sub-agents stay with the sub-agent.
2. `eight76 setup` and `eight76 doctor` cover every Claude account the machine knows, from the accounts registry, and respect `CLAUDE_CONFIG_DIR` when it is set. Setup writes the hooks and the variable, and keeps every other key and every hook that is not its own. Doctor names an account with missing hooks or without the variable.
3. A launch sets the variable for Claude Code too, so that it does not depend on the settings file.
4. The launch prompt of a Claude worker names the native tools first, says that they may need loading, and gives `projects_session` only as the way out when they are missing. A list goes out once, not both ways.
5. The reminder covers root sessions and launched workers. A root session gets it after 15 minutes of tool use without a list, or with an old one, at most once every 15 minutes. A session with fewer than ten tool uses never gets it. Sub-agents stay without it.
6. The reminder names the native tool when the session has used it, or when the variable is set.
7. After a compaction or a resume, the next native update must not replace the stored list with one item.
8. The live record says why there is no list, with one field `todo_state`:

| Value | When |
| --- | --- |
| `synced` | A list was received |
| `none` | The harness has a to-do tool and no list was received |
| `unsupported` | The harness has none, by the table that `hook-config.ts` already implies |

9. No change to how a card looks. The owner designs that.

Phase 3 changes other parts of `hook-run.ts` at the same time. Keep your changes there small.

## Cases to test

| Case | Result |
| --- | --- |
| Transcript with `TaskCreate`, its result, then `TaskUpdate` | One list with the right states |
| The same transcript read twice | The same list, no duplicates |
| Five accounts, one without hooks | Setup repairs it, doctor named it |
| Settings file with other `env` keys | Kept, variable added, second run changes nothing |
| Root session, 20 minutes and 30 tool uses, no list | One reminder |
| Root session, 20 minutes and 3 tool uses | None |
| Resume, then `TaskUpdate` of a known task | Whole list kept |
| Codex, Claude Code and a harness without a tool, no list | `none`, `none`, `unsupported` |

## Verification

The changed tests, and the typechecks of `cli`, `sdk` and `apps/api`.
