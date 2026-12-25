# Shape of a batch

## Context

Reviewing 34,328 tests took 190 launches from a shell script, which filled the queue and blocked other orchestrators.

## Decision

A batch is one execution under the orchestrator, run by the local daemon. It stores how many inputs are done, running and failed, and its workers are its children. The daemon starts a worker only when fewer than the batch's limit are queued or running. The batch's state is kept in the daemon's folder, so it survives a restart.

## Rationale

Executions already have a parent, a state and a place in the live view, so progress needs no new record.

## Alternatives considered

- **A new batch table.** More to build, for the same information.
- **Queue everything and let admission sort it out.** That is what flooded the queue.

## Consequences

Input text stays on the machine. 876 stores the counts, and the names of up to 100 failed inputs.
