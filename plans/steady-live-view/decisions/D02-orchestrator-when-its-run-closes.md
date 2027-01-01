# What happens to an orchestrator when its Run closes

## Context

A launch for another Issue moves the orchestrator to that Issue's Run. When the Run closes, every open session on it ends, and the orchestrator can launch nobody.

## Decision

A top-level session whose process is alive, or that was active in the last 15 minutes, does not end with its Run. It moves to the standing Run for sessions without an Issue and keeps its id, its to-do list and its workers on other Runs. Workers of the closed Run end as today.

## Rationale

The Run is finished, the person's session is not.

## Alternatives considered

- Never move an orchestrator at a launch: the live view would then name the wrong Issue.
- Let it start a new session: it loses its id, its workers and its history.

## Consequences

The sweep that ends quiet sessions still applies, so nothing stays open for days because of this.
