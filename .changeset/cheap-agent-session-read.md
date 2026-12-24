---
'@876/projects-api': patch
'@876/projects': minor
---

Reading one agent session loads only that session, its parents and its children. Callers that poll can ask for the state alone with `agentSessions.retrieveStatus`, and an unchanged session answers `304`. Session updates, heartbeats and runtime events write only what changed.
