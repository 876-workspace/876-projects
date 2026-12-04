# Only machine safety holds or refuses a launch

## Context

`evaluateMachineAdmission` (`cli/src/daemon/delegate-admission.ts`) and the server policy
(`apps/api/src/modules/execution-requests/execution-request.policy.ts`) hold launches for `FAIR_SHARE` (one
queued request per orchestrator) and `MACHINE_AT_CAPACITY` (worker slot limit) even when memory is free.
The owner's servers then sit idle. Out-of-memory kills, not slot counts, are what crashed machines.

## Decision

A launch is refused only for: no credentials, no permission, machine offline or draining. It is held only
for: memory pressure, insufficient memory, or a pending `--after` dependency. Fair-share and slot counts
are reported in the admission numbers and as a warning line, never as a hold. Low quota is never a hold.

## Rationale

The memory check protects the machine; the other rules only slowed work.

## Alternatives considered

- Configurable policies (observational, cooperative, managed): deferred until more than one person runs a
  fleet.

## Consequences

`FAIR_SHARE` and `MACHINE_AT_CAPACITY` stop being hold reasons. Their reason codes may remain only as
warning codes.
