# Closer for run-finalize closes

Extends the feed plan's D06 (who closed it).

## Context

CORE-181 shows no closer. Its `closed` event is `system` / `run-finalize`. The lookup only matches a completed execution assigned to the issue or to the Run's issue; the agent that did the work was assigned elsewhere. The issue's own events name it: an `agent` `status-changed` event with an `agex_` actor 1.5 hours before the close.

## Decision

When the close is `run-finalize` and no execution matches, use the newest issue event before `completedAt` whose `actor_type = 'agent'` and whose actor is an execution id, and attribute the close to that execution.

## Consequences

Run-finalize closes get a model when any agent touched the issue. Issues closed by finalize with no agent event stay without a closer.
