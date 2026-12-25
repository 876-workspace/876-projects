# Fields a person may not see

## Context

`toLiveView` leaves `machineId`, `account` and `runtime` out for a member who looks at someone else's agent. Counts and filters can say the same thing in another way.

## Decision

- `machine` and `account` are absent, not null, when the viewer may not see them. They are null when they are not known.
- `queue.detail` follows the same rule, because its text can name a machine or an account. `queue.reason` is a fixed code and is always there.
- A filter on `machine` only finds records whose machine the viewer may see.
- Agents in Projects the viewer cannot read are left out of lists, counts, changes and expanded records. An orchestrator whose own Project is not readable is not found, and its readable agents then appear at level 1, as today.
- An agent without a recorded owner is nobody's own.
- The token of a delegated worker cannot read these requests, as it cannot read the present live view.

## Rationale

The rule for who sees what stays the one of the present live view. Absent and null mean different things, so a reader can say "hidden" or "unknown".

## Consequences

Two people can see different counts for one orchestrator.
