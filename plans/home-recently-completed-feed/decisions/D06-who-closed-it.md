# Who closed it

## Context

Every status change to a completed state writes an `IssueEvent` of type `closed` with `actorType` (`user`, `agent` or `system`) and `actorId`. Activity history already resolves `agex_` execution ids to an agent identity (`src/features/projects/load-activity-agents.ts`, `activity-agent.ts`).

## Decision

The closing actor is the newest `closed` event for the issue. A `user` actor shows the person's avatar and name from the existing member lookup. An actor whose id is an execution id shows that execution's model and harness, resolved with the same catalog code as today's recent-work rows (`resolveModel`, `resolveHarness` in `home-dashboard.recent-work.ts`). A `system` actor with no execution id shows no actor, and the row still shows.

## Rationale

The event log already records who closed each issue; no new tracking is needed.

## Alternatives considered

Use the assignee: wrong whenever someone else or an agent closed it.

## Consequences

Unverified: how the delivery lifecycle records closes it makes on Run completion. Phase 1 confirms it in code and, if those closes carry no execution id, links them to the issue's newest completed execution that finished at or before the close. The counts' agent split follows the same rule.
