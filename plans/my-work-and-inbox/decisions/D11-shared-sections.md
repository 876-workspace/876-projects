# Home and My Work share section components with a scope

## Context

Home already has recently completed (`plans/home-recently-completed*`), and earlier plans also put the agenda and "completed today" on Home. My Work needs the same things for one person.

## Decision

Completed today, the agenda, recently completed and the activity feed are single components with a `scope` prop. Home passes `organization`, My Work passes `user`. Data loaders take the same scope.

## Consequences

Phase 6 moves the existing Home components to a shared folder instead of writing new ones.
