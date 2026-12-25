# When a Run closes by itself

Status: accepted

## Context

A Run can deliver several Issues: each Run step and Brief can name its own. Sessions keep working after an Issue closes (PROJ-107).

## Decision

A Run closes by itself only when its own Issue and every Issue named by its steps and Briefs are closed, no session of it is running, and no Brief is ready, dispatched or running. It is `completed` when its own Issue is done and it had an execution, and `canceled` when the Issue is canceled or nothing ever ran.

## Rationale

This closes finished Runs without cutting off a plan whose later phases are still to come.

## Alternatives considered

- Close the Run with its own Issue alone: it would end plans whose first Issue finishes early.
- Let any session complete any Run: a worker could end another person's delivery.

## Consequences

A closed Run keeps a summary that says the server closed it and why.
