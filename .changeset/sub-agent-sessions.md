---
'@876/projects-mcp': minor
'@876/agent-runtime': patch
---

A sub-agent that shares its orchestrator's MCP connection keeps its own session: it can update and end it. While such a child is open, `projects_session` `update` and `end` without `session` change nothing and name the sessions to choose from.
