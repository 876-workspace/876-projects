---
'@876/agent-runtime': minor
'@876/projects-mcp': minor
'@876/projects': minor
---

The CLI, hooks and MCP server make about 72% fewer requests for the same work. Processes on one machine share what they read, session updates are combined, and an unchanged session costs a `304`. The live activity line can be up to two minutes old, and work from another machine starts, or stops, within a minute.
