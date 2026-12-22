# Silence from a cloud agent

## Context

A cloud agent can stop, run out of usage or lose its key without telling anyone.

## Decision

Show what is known: the last message and the time since it. After 2 hours without a request, the card says "No update for 2 h" in the warning tone. Never show a cloud agent as running, and never end its work because it is quiet.

A handoff without a key says "No updates expected".

## Rationale

The false "running" states in the live view come from guessing. The time since the last update is a fact.

## Alternatives considered

- Mark it failed after a time: a long test run would look like a failure.

## Consequences

People decide when a quiet handoff is dead, and close it.
