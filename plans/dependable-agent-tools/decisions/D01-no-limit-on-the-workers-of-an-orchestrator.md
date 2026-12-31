# No limit on the workers of an orchestrator

Status: agreed

## Context

The preference `delegation.maxConcurrentWorkers` refuses a launch when an orchestrator has 20 open workers. Its default is also its highest value. On 2026-12-31 it refused launches while 2 workers ran, because 18 canceled ones were counted.

## Decision

Owner, 2026-12-31: there is no limit on the number of agents an orchestrator manages. The preference, its check and its error are removed, not raised.

What protects a machine stays: its memory floor, its slots and the queue. A full machine holds a launch in the queue and never refuses it for the number of workers. The rule for the depth of delegation stays too.

## Consequences

How many agents work on one AI account is the orchestrator's own choice. The live view has to stay readable with many agents (Phase 7).
