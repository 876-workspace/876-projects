---
'@876/projects': minor
'@876/projects-api': minor
'@876/agent-runtime': patch
'@876/projects-mcp': minor
---

One calculation now decides what a request is worth and what was paid for it. The usage summary, the AI reports, the statistics, the run timeline and `usage.summary` show the same figures.

Totals change, for these reasons:

- The API-price value uses the developer's own public prices, at the time of each request, and charges one-hour cache writes at their own rate. A gateway's prices only estimate what was paid there.
- Money that was paid is its own amount. A subscription pays 0 for a request, and an unknown payment stays unknown.
- A price for a long prompt applies only to a single request above the limit, not to the sum of a session.
- Estimates that a tool or an agent made itself no longer count as cost.

An Execution can also return its share of the plan's price. Payments and shares are visible to the owner of the account and to organization administrators.

Run `usage:recompute` after the migration. Until then the amounts are unknown; the token counts keep their values.
