---
'@876/projects': minor
'@876/projects-api': minor
'@876/projects-mcp': minor
---

List the Runs of every project you may read in one call (`GET /delivery/runs`, `delivery.runs.listAll`), and complete a ready or implementing Run without moving it to verifying first. The MCP `run.list` tool now takes the list's filters; its `ref` argument is now `issue`, is optional, and each result row is a short summary of the Run.
