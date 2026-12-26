# Starting commands by memory

## Context

The queue starts one check or test for each machine. That is too many for hz-main when other work runs, and too few for powerhouse.

## Decision

A command starts when its expected memory fits:

`available memory - growth still expected of running commands - reserve >= expected memory of the command`

- Expected memory: the value given with the command, else the measured 90th percentile of the same command in the same repository, else the default of its class.
- Growth still expected: for each running heavy command, expected memory less what it uses now, not below 0.
- Reserve: 15% of the machine's memory, at least 1 GB and at most 4 GB.
- The limit on the number of heavy commands stays at half the cores.
- `deploy` and `migrate` stay one at a time. `check` and `test` do not.
- Smaller commands may pass a larger one that does not fit, for at most half of its waiting time.

## Rationale

Memory is what runs out. The daemon already measures it for each command.

## Alternatives considered

- **A fixed number for each machine.** Ten agents that read files need less than two type checks.
- **Available memory alone.** Three commands that start together all see the same free memory. This is what happened on 26 December.

## Consequences

On powerhouse several checks run at once. A new command uses the default of its class until it has been measured.
