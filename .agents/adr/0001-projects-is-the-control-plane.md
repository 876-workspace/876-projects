---
status: accepted
category: architecture
---

# 876 Projects is the control plane

Agents skip presence, the MCP and plan import because each repository's instructions act as their own authority, and repository text outranks 876 guidance. 876 Projects owns plans, decisions, docs, guidance and agent lifecycle, while repositories hold code, local commands and a short bootstrap: the shared charter block and `.876/project.json`. Locked organization guidance is not overridden by repository workflow text, though the user's own instructions still win.

## Considered options

- Per-repository instruction copies kept in sync by hand — they drifted within days.
- A separate configuration repository — one more thing to sync.
