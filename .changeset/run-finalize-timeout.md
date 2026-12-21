---
'@876/projects': patch
'@876/agent-runtime': patch
'@876/projects-api': patch
---

`eight76 run finalize` waits up to 5 minutes for the server instead of 15 s, tells you to rerun when the answer is lost, and the server records commits and code-path Decisions with far fewer database round trips. `PROJECTS_API_TIMEOUT_MS` is no longer capped at 45 s.
