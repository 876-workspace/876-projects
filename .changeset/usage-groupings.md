---
'@876/projects': minor
'@876/projects-api': minor
'@876/projects-mcp': minor
---

See what a Brief, phase, plan, session, role, account or single agent used, for itself and with everything that it started.

The usage summary has nine new groupings and seven new filters, names every group, and can return the largest groups with the rest added up. For named work the dates are optional. Sessions without any captured usage now count as incomplete, where they were missing before.

`usage.retrieve` of an execution returns `own`, `inclusive` and `agents` instead of one set of figures at the top level.

The MCP tool `usage.summary` takes keys such as an Issue key or a Plan key, prints names instead of ids, and ends after 25 groups with one line for the others.
