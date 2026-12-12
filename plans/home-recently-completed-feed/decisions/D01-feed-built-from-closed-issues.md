# Feed built from closed issues

## Context

Since 2026-12-06 (plan `home-recently-completed`) the Recently completed card lists completed agent executions from `listRecentFinishedWork`. Issues closed by people never appear, and agent runs that close issues are a subset of closed issues. On 2026-12-12 the owner described the card as an organization-wide view of what just happened.

## Decision

The card is built from closed issues. Agent work appears through the issues it closed, marked with the agent's model and harness.

## Rationale

Closed issues cover both people and agents in one list. Execution-only rows miss manual work; showing both would list the same work twice.

## Alternatives considered

- The viewer's own projects, last five closed issues: simple, but at agent speed five rows cover minutes and there is no organization view.
- Two cards (agent runs and closed issues): duplicates every agent close.

## Consequences

`listRecentFinishedWork`, `selectCompletedRecentWork` and `buildRecentWork` are no longer used by Home. Agent runs stay visible on the Agents card and `/reports/runs`.
