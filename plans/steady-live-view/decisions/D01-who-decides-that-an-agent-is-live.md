# Who decides that an agent is live

## Context

The server works out the state from the heartbeat. The page does it again with its own clock, which goes on while no data arrives.

## Decision

The server decides. The page lists what the last successful read listed. Its clock only draws times. An agent that has gone quiet stays on the page, marked with how long ago it was heard from, until the server ends it or leaves it out. When reads stop or fail, the page says how old its data is.

## Rationale

Missing data about an agent is not news that the agent has stopped.

## Alternatives considered

- A longer time limit in the page: it only makes the fault rarer.
- Polling at full speed in every tab: it costs reads for screens that nobody looks at.

## Consequences

A page without a connection shows old agents, with the age of the data beside them.
