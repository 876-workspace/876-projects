# Agents read metrics through projects_read

## Decision

The MCP gets no new tool. `projects_read` gains resource `metric` with actions `list` (definitions) and `get` (a batch query: `refs` are metric keys, `filter` holds scope, window and breakdown). It uses the same endpoint, access checks and 12-metric limit as the web app.

## Rationale

The MCP surface stays at six tools; agents learn one more resource name.
