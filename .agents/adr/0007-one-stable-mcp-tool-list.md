---
status: accepted
category: architecture
---

# The MCP tool list is the same for every caller

Visibility was standing in for authorization, but the server already authorizes every operation. `tools/list` is therefore identical for every principal, role and feature state for the life of the connection, and authority is checked on each call.

## Considered options

- Per-role connections — need launcher changes and still vary across sessions.
