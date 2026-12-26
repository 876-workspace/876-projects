---
'@876/projects': minor
'@876/projects-api': minor
'@876/agent-runtime': minor
---

Usage of sessions that were missing until now:

- A Claude worker that the daemon launches sends its request events to Projects, so background requests such as compactions count too. The events hold no prompt, answer, command or path. It is off when usage tracking is off for the project, or when you already use telemetry of your own.
- A session that you start by hand is read from its own tool folder, also in a Rex terminal, and each conversation in one process gets its own requests.
- A Codex worker is read by the session that it names on its output.

When the session of a tool with readable usage cannot be found, its usage says so.
