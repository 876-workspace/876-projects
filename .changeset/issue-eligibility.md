---
'@876/projects': patch
'@876/projects-api': patch
'@876/projects-mcp': patch
'@876/agent-runtime': patch
---

Agent guidance and tool descriptions now say what qualifies for an Issue and where other findings go. A session started with no Issue and no Goal joins the Project's standing "Agent sessions without an Issue" record instead of creating an Issue from its title. `issue.claim_or_create` and `eight76 claim` require a finding kind (`owned_defect`, `operational` or `unverified`); only `owned_defect` creates an Issue.
