# Use of another machine

## Context

powerhouse has 30 GB and ended nothing. hz-main has 7.7 GB. Orchestrators start most work where they are.

## Decision

- When a heavy command has to wait, or does not fit, its first line names a machine that has the memory, with the command to run it there.
- `eight76 delegate` without `--machine` chooses the machine with the most free memory that has the tool, the account and the repository. It says which one and why.
- Nothing moves by itself. Uncommitted changes exist on one machine only.

## Rationale

A check of a commit can run anywhere. A check of a working tree cannot.

## Alternatives considered

- **Move commands automatically.** It would test other code than the agent has in front of it.

## Consequences

Workers go to powerhouse first while it has room. An orchestrator that names a machine still gets it.
