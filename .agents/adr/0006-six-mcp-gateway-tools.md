---
status: accepted
category: architecture
---

# Projects MCP exposes six gateway tools over an operation registry

The cost of MCP tools is in the number and size of their schemas, not in the work. The server exposes exactly six tools (`projects_context`, `projects_read`, `projects_write`, `projects_describe`, `projects_workflow`, `projects_session`) that dispatch to registered operations by resource and action, so the model sees a constant, small surface.

## Considered options

- Trimming the existing role profiles — still 20 to 60 tools, and each session would pick a profile.
- One `execute` tool — hides reads behind a destructive annotation and makes permission prompts meaningless.
- Per-domain tools — about 15 tools that grow with every domain.
