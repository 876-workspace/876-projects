# States and counts

## Context

A session has an execution status, a process status, a state worked out from its last sign of life, and an outcome. Readers combine them in different ways.

## Decision

Each record has one `state`: `queued`, `running`, `finished` or `failed`. The counts use the same four words, and their sum is `total`.

| State | When |
| --- | --- |
| `queued` | The launch waits for a machine or is starting, and the session has not begun |
| `running` | Begun and not ended, also when it is quiet or waits for a usage limit |
| `finished` | Ended with outcome `completed`, `handed_off` or `cancelled`, or its Run was completed or canceled |
| `failed` | Ended with outcome `failed`, or ended without an outcome |

Only a recorded end counts: an outcome, an end time, an ended execution status or an ended Run. A process that was seen to exit while nothing is recorded yet stays `running` with health `stalled`, until the server ends it within minutes. Otherwise a worker would show as failed for a moment before its own report arrives.

`health` says how a running agent is doing: `active`, `idle` or `stalled`. It is null in every other state. `outcome` keeps the exact outcome.

An orchestrator is listed at level 1 while it is running or queued, or while an agent under it is.

## Rationale

A quiet agent still holds its machine and its Issue, so it counts as running. A cancelled one did not fail.

## Alternatives considered

- `stalled` as a fifth state: every reader would have to know whether to add it to running.

## Consequences

`agent_counts` counts all agents ever launched under the orchestrator, each Execution once. A retry is an Execution of its own. Cloud agents are not counted, because they are handoffs.

`todo_counts` counts every todo, also a skipped one, as the session answer does today.
