---
'@876/projects': minor
---

Change the Home dashboard `recentlyCompleted` contract. Rows are now a union on `type` (`issue` or `rollup`), grouped by goal, else project, else issue, with a stable `key`, the project identity and an `attribution` object of people, models and team. `counts.total` is renamed to `counts.issues`, and the `kind` and `actor` row fields are removed.
