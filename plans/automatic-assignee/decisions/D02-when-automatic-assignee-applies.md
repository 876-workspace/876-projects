# When automatic assignee applies

## Context

The rule must never override a person's choice or surprise people editing in the web app.

## Decision

It applies only when the Issue has no assignee, the request did not mention the assignee (an explicit null keeps the Issue unassigned), and the actor is an agent or an API or MCP caller. It fires when the status moves out of To do or Backlog into a started state, and when a Run or agent session starts on the Issue. Moves to In review and Done also assign an Issue that is still unassigned. People editing in the web app are not affected. A project setting turns it off; the default is on.

## Rationale

Agent work is where the gap is. The web app already has an assignee picker, and silently assigning on a drag would be a surprise.

## Consequences

The first automatic assignment sticks; later agents on the same Issue change nothing.
