# Sessions of cloud agents

## Context

`reconcile` and `endOrphanExecutions` end sessions that have no process and no recent activity, after 15 minutes to an hour. A cloud agent has no process that 876 can see, and is often quiet for longer.

## Decision

Each started item has a root Execution with a runtime binding of provider `handoff` and authority `external`. Cleanup jobs skip that provider. The Execution ends when the item finishes, or when the handoff closes or expires.

The Execution has no parent. The orchestrator that created the handoff is stored on the handoff.

## Rationale

`endSessionDescendants` ends every child when a parent session ends, and the planning session normally ends right after the handoff.

## Alternatives considered

- A long idle limit for these sessions: any limit is a guess about an agent nobody can observe.

## Consequences

Expired handoffs must end their open Executions, so the hourly job closes them.
