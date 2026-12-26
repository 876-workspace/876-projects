# Separate facts about an agent

Status: agreed

## Context

Several defects come from reading one fact as another. A process that exits with code 0 and no report is recorded as failed work. A quiet hook is shown as "Waiting for the next prompt". An open launch request keeps a finished session alive.

## Decision

Each fact has one source, and no fact is worked out from another unless this table says so.

| Fact | Source | Never worked out from |
| --- | --- | --- |
| Outcome of the work | The final report, or the outcome the worker gave when it ended its session | The exit code alone |
| Process is alive | The daemon's observation of the process | Hooks, reports |
| Current activity | The newest prompt, tool or turn event | Session state |
| Progress of a task | The worker's todo list | Activity |
| Progress of a plan | The phase's Issues and final reports | The number of workers |
| Ownership of an Issue | A claim of an open session | The status of the Issue |
| Freshness | The time of the newest signal of that fact | The time of the request |

A fact with no fresh source is "unknown". It is never shown as idle, waiting or failed.

## Consequences

No new table, field or status. The queue and messages plan can read these facts and does not work them out again.
