---
'@876/projects': patch
'@876/agent-runtime': patch
'@876/projects-api': patch
---

Delegations launched at the same moment no longer fail while they wait for each other. A launch waits up to 60 s instead of 5 or 15 s, the server gives a queued launch 40 s and answers "database busy" instead of a 500 when it gives up, and the SDK retries that answer without starting a second worker.
