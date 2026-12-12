# Home contract replaces recentWork

## Context

`homeDashboardSchema` in `sdk/src/home-dashboard.ts` carries `recentWork.items` (`homeRecentWorkSchema`). Its only readers are `src/features/home` and the SDK tests.

## Decision

Add `recentlyCompleted` with `windowSeconds`, `counts { total, agents, people }`, `scope` and `rows`. A row is either a single closed issue or a group, with actor, project, newest `completedAt` and the issues. Remove `recentWork`, `homeRecentWorkSchema` and the `includeDelivery` fetch it needed. Add a changeset, as other Home contract changes did.

## Rationale

Keeping both doubles the Home query cost for a field nothing reads.

## Alternatives considered

Keep `recentWork` deprecated for a release: no outside reader was found to protect.

## Consequences

`includeDelivery` stays on the query if the Agents card still uses it; Phase 1 checks and removes it only if unused.
