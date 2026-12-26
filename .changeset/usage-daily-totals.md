---
'@876/projects': minor
'@876/projects-api': minor
---

Usage summaries, the subscription share and budgets read daily totals instead of every request, so long date ranges stay fast.

A usage budget only warns now. It never refuses a delegation, and the error `projects/usage-budget-exceeded` is gone. You choose what it counts: what was paid beyond your subscriptions, or the API-price value of all usage. Existing budgets count what was paid. The settings screen has fields for a budget instead of JSON.

Run `usage:recompute --apply` after the migration. Until then, summaries do not show earlier usage. Without `--apply` the script prints how many executions would change.
