---
'@876/agent-runtime': patch
'@876/projects': patch
'@876/projects-api': patch
---

The agent service now reads the to-do list, activity and model of Claude Code from the tool's own record and sends them until Projects holds the same, so a lost event no longer leaves a card wrong. A stopped runtime observer resumes after the service restarts.
