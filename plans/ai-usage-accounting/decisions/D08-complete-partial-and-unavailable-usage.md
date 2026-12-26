# Complete, partial and unavailable usage

## Context

Missing usage looks like no usage today.

## Decision

The usage of an execution has one of three states.

| State | When |
| --- | --- |
| `unavailable` | There is no record |
| `partial` | At least one reason below applies |
| `complete` | The session ended, its last read finished afterwards, and no reason applies |

| Reason | Meaning |
| --- | --- |
| `running` | The session has not ended |
| `older-reader` | Records remain from before the re-read |
| `self-reported` | The only record is a session total from the agent |
| `missing-counts` | A record has no input or no output count |
| `tool-total-higher` | The tool's own total is higher than the captured sum |
| `file-missing` | The session file no longer exists |

A group is complete when all its executions are. Otherwise it is partial and says how many of them are not complete.

## Rationale

Three states are enough to decide whether to trust a number.

## Alternatives considered

- **A percentage.** The missing part is unknown, so the percentage would be invented.

## Consequences

Counts that a tool did not report are null in the database, the API and the client.
