---
'@876/projects': patch
'@876/agent-runtime': patch
'@876/projects-api': patch
'@876/projects-app': patch
---

An orchestrator can launch any number of workers. The setting "Workers at once" and its error are gone; a full machine still holds a launch in its queue until a slot is free.
