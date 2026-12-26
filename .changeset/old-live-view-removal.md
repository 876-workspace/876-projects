---
'@876/projects-api': minor
'@876/projects': minor
'@876/agent-runtime': minor
'@876/projects-mcp': minor
---

The old live view is removed: the route `GET /delivery/agent-sessions/live`, `agentSessions.live`, `toLiveView` and `formatLiveLines`. Read the live records through `projects.live`. The type of one agent is now `LiveAgent`.

Update the tools on every machine. An older `eight76` or 876 MCP calls the removed route and gets "not found".
