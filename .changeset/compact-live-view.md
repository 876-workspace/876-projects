---
'@876/projects-api': minor
'@876/projects': minor
'@876/agent-runtime': minor
'@876/projects-mcp': minor
---

See who is running now, one level at a time, with `eight76 live`, the MCP operation `session.live` or `projects.live`: orchestrators with counts of their agents and todos, the agents of one orchestrator, and the todos of one agent. `eight76 live <id>` reads the next level, and `--json` prints the list object of the API. `session.live` takes `scope` in place of `team`, returns the list object itself, and reads only what changed with `since`. Members see the machine and account of their own agents only.
