---
'@876/agent-runtime': patch
'@876/projects': patch
'@876/projects-api': patch
'@876/projects-mcp': patch
---

A worker keeps its access until it ends, stops at its longest runtime and can be canceled while it is still starting. `--after` and `--max-wait` work for workers on any machine.
