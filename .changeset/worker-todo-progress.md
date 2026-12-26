---
'@876/projects': patch
'@876/agent-runtime': patch
---

The current todo of a worker follows its work. A launched Claude Code worker is told to send its todo list with `projects_session` and is reminded when the list is older than 15 minutes. A Codex plan whose items have no status shows its first open item as the current one.
