# Team and organization work visibility comes after Teams and roles

## Context

Owner, 2026-12-15: in an enterprise, supervisors and admins need to see what everybody is working on, has planned or scheduled today, and what their agents are running. This is a requirement, not something to avoid. Visibility rules need real roles, and the Teams, people and roles plan (Oct 23) is not built yet.

## Decision

- This delivery builds nothing that only admins see. It keeps these seams so Team Work can be added without rework:
  1. Every My Work query takes a `subject` user, not only the session user. Access checks allow only self for now.
  2. Today sections take a scope (`user`, later `team`, `organization`).
  3. Agent states come from one resolver that works for any user (D07).
  4. Activity reads by actor and by responsible person.
  5. Inbox items are always private to their recipient, including under Team Work.
  6. Layout blocks carry a scope.
- Later Issues (under the Goal "Team and organization work visibility"):
  - Team Work surface
  - organization-wide Live View of everyone's agents
  - "what admins can see" panel and organization visibility policy
  - supervisor view of a person's day: planned, scheduled, working, done
  - workload and capacity by person

## Consequences

The order is: condensed My Work, then personal My Work, then Teams and roles, then Team Work.
