# Observed state

## Context

Agents forget to report that a command started or finished, and wrong reports are worse than none.

## Decision

| Fact | Source |
| --- | --- |
| Which heavy command runs, and for whom | Process table and the scope of the command |
| Its memory | The scope, else the process tree |
| That it finished, and how | The process and its exit code |
| That an agent waits for memory | The queue of the daemon |
| That a machine is reachable | Its heartbeat |
| What an agent intends to do | The agent, in a message. Nothing depends on it |

Agents are never asked to update the queue.

## Rationale

The daemon can see all of this without an agent's help.

## Alternatives considered

- **Tools that reserve and release memory.** Each forgotten release would hold memory until it expires.

## Consequences

A session that waits for a heavy command shows "Waiting for memory" or "Running a check", and is not called stalled.
