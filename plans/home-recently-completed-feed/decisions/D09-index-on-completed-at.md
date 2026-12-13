# Index on completedAt

## Context

`Issue` has no index that leads with `tenantId, completedAt`. The feed sorts and windows by `completedAt` for a tenant on every Home load.

## Decision

Add `@@index([tenantId, completedAt])` to `model Issue` with a new migration under `apps/api/prisma/migrations/`.

## Rationale

Home loads often. A scan of a tenant's issues sorted by `completedAt` grows with the issue count.

## Alternatives considered

Read `projects_activity_events` by event type: its only index leads with entity, so it needs a new index too and returns events, not issues.

## Consequences

`pnpm check:database` must show no new violations compared with `main`, which already has 11.
