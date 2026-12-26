# Level of each request

## Context

Today one answer holds every orchestrator, every agent and every todo. The size grows with the history of the work.

## Decision

A request returns one level: orchestrators with counts, the agents of one orchestrator, or the todos of one agent. A list inside a record (`agents`, `todos`) is absent unless it is asked for with `expand[]`. An expanded list holds its first 10 records with `has_more` and `url`. Only the paths in the contract can be expanded, and `data.agents.data.todos` is the deepest. A list request that expands `agents` or `todos` returns at most 10 records.

## Rationale

A list of orchestrators answers "who is working on what". The counts tell whether it is worth asking for more.

## Alternatives considered

- One tree with a depth parameter: the caller cannot page the agents of one orchestrator.
- Empty lists instead of absent ones: they would read as "has no agents".

## Consequences

The same rule as "Children are counted and not included" in the plan "Leaner agent calls".
