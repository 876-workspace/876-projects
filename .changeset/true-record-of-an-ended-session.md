---
'@876/projects-api': minor
'@876/projects-app': patch
'@876/projects': minor
'@876/projects-mcp': minor
'@876/agent-runtime': patch
---

A session that ends leaves its open to-dos as skipped, for every outcome, and the answer says how many. A session that was taken over has the end reason `taken-over` with the id of its successor. A session has one spelling for a canceled outcome, `canceled`. The API still accepts `cancelled` as the outcome of a session end from tools that are not rebuilt yet, and that ends with the next release. `endDetail` without `endReason` is refused.
