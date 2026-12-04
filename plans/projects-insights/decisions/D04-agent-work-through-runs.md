# My Work finds agent work through runs, without auto-assigning

## Context

Agent-created Issues have no assignee and no creator user. Owner, 2026-12-04: My Work should show all open Issues assigned to me. Agent writes carry the execution as the actor (`creatorActorType = 'agent'`, `creatorActorId = <execution id>`, set in `apps/api/src/http/internal-auth.ts`), and each execution belongs to a run with `createdByUserId`.

## Decision

- No automatic assignment. Assignment stays an explicit choice.
- My Work has four sections: Assigned to me; Created by me or my agents (creator user is me, or the creating execution's run was created by me); My agents' work (Issues with a `queued` or `running` execution on a run I created); Upcoming and reminders.
- All resolved with read-only queries in the calendar module. No schema change.

## Rationale

The owner sees their agents' work immediately without rewriting who is responsible for each Issue.

## Alternatives considered

Assign every agent-created Issue to the run's creator: fills Assigned to me with work nobody chose. The owner can still ask for it; it would be a one-line default in `issues.service.ts`.

## Consequences

If a run has no `createdByUserId`, its Issues don't appear under my agents. Phase 2 reports how many runs lack it.
