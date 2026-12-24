# Row contract replaces the old row shape

## Decision

`recentlyCompletedSchema.rows` becomes a discriminated union on `type`: `issue`, `rollup`, `goal`, `release` (Phase 1 ships `issue` and `rollup`; Phase 3 adds `goal` and `release`). Each row has `key`, `project` (with identity for `ProjectMark`), `completedAt` and `attribution { people ≤3, peopleCount, models ≤3, modelCount, team, teamCount }`. The response adds `scopes` (Phase 2), `windowSeconds: 86400 | 604800` (Phase 3) and `counts { issues, goals, releases, agents, people }`.

The old `kind`/`actor` shape is removed, not aliased. `completedScope=projects` and `?completed=projects` stay accepted because links exist. A changeset records the SDK change.
