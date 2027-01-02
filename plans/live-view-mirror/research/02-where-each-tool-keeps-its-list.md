# Where each tool keeps its list

## Questions

Which record does each tool keep of its to-dos, how stable is it, and what has to be switched on?

## Findings

| Tool | On disk here | In the documentation |
| --- | --- | --- |
| Claude Code 2.1.358 | `tasks/<session>/<n>.json` for a session, nothing for the sub-agents read | Task tools are off by default for newer models; `CLAUDE_CODE_ENABLE_TODO_TOOLS=1` turns them on. Hooks `TaskCreated` and `TaskCompleted` carry `task_id` and `task_subject`. The folder `tasks` was not found in the documentation |
| Codex 0.169 to 0.180 | No plan in any file read | `update_plan` is off since 0.152 and needs `tools.update_plan.enabled = true`. The app server sends the whole plan with each change, and it is not kept in the history |
| Grok 1.0.122 | `resources_state.json` and `plan` updates in `updates.jsonl` | The guide on sessions names `plan.json` for the list. That file was in none of 12 sessions |
| opencode 1.18 | Table `todo`, 426 rows | The server has `GET /session/:id/todo` and the event `todo.updated`. Reports say that version 2 left the tool out for a time |
| Antigravity 1.6.7 | `update_steps` in `transcript.jsonl`, the steps as text | Hooks carry `toolCall`, `conversationId` and `transcriptPath` |

## Recommendations

- Read the files. They are there for a chat and for a worker, before and after a restart.
- Treat every form as one that can change: say "unreadable" and never guess.
- Do not use the hooks `TaskCreated` and `TaskCompleted` for the list: they name one task, and no change of its title or its start.

## Sources

Read on 2027-01-02 through search results, not as whole pages, because this session could not open pages:

- [Claude Code hooks](https://code.claude.com/docs/en/hooks), [tracking of to-dos](https://code.claude.com/docs/en/agent-sdk/todo-tracking) and [tools](https://code.claude.com/docs/en/tools-reference)
- [Codex 0.152.0](https://github.com/openai/codex/releases/tag/rust-v0.152.0), [the change that made the plan tool optional](https://github.com/openai/codex/pull/41744) and [the missing documentation](https://github.com/openai/codex/issues/42365)
- [opencode server](https://docs.opencode.ai/docs/server/) and [the to-do endpoint of version 2](https://github.com/anomalyco/opencode/pull/52690)
- [Antigravity hooks](https://antigravity.google/docs/hooks/)
- The guide of Grok that is installed with it, `~/.grok/docs/user-guide/17-sessions.md`

## Limitations

The files were read on hz-main, and the sessions of Codex on both machines. The worker of Phase 5 confirms each form with a fresh session before building on it.
