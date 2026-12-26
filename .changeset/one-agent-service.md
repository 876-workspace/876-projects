---
'@876/projects': patch
'@876/agent-runtime': patch
---

A machine with the agent service installed now runs one daemon under systemd. A command that finds no daemon starts the service, a service that finds another daemon running ends instead of restarting, `eight76 setup` updates an old service unit and `eight76 doctor` names a daemon that runs outside it.
