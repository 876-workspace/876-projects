# Todos of Claude workers

## Context

`claude -p` has no todo tool, but the launch prompt tells the worker to use one and says that hooks send the list.

## Decision

A Claude worker sends its todos itself, with `projects_session` `update` and `tasks`. The launch prompt says so, and a hook reminds the worker when its list is older than 15 minutes while it keeps using tools, at most once every 15 minutes. Other coding tools keep their native todo tool.

## Rationale

It works with every installed version and does not depend on a setting of the tool.

## Alternatives considered

- Switch the native tools on with `CLAUDE_CODE_ENABLE_TODO_TOOLS` or `CLAUDE_CODE_ENABLE_TASKS`: the names are in the program, but the effect was not tested. The orchestrator tries it after this plan; if it works, the native tool can replace the reminder.
- Guess progress from changed files: a wrong "done" is worse than an old one.
