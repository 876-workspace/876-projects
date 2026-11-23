---
name: delegation
description: Coordinate authorized AI delegation or invoke another model CLI for a scoped task.
---

# delegation

Current user and harness instructions decide whether delegation is allowed and which model to use.
This skill grants no delegation, commit, push, or external messaging permission.

Track work in 876 Projects and follow the MCP server's delegation guidance.
Start workers with the `delegate.start` workflow or `eight76 delegate`.

Issue status is live: an Issue moves to In progress (`in-progress`) when a worker or orchestrator starts it, In review (`in-review`) when its PR opens or only owner-led verification remains, and Done (`done`) when its PR merges; back to To do or Canceled when work is abandoned. 876 makes these moves automatically (delegation start, a final completed report, a merged linked PR, finalize and reconcile); they only go forward, never touch Canceled Issues, and are recorded in Issue history with the actor. If you start or abandon work outside those paths, move the Issue yourself.

Read [.agents/skills/delegation/references/cli.md](references/cli.md) only for the selected
harness and task. For a connector-only GPT Web brief, also read
[the GPT Web procedure](references/gpt-web.md). Do not load unrelated harness sections.
