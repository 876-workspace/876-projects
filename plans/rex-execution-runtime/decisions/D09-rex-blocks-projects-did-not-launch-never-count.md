# Rex blocks Projects did not launch never count as workers

## Decision

Only blocks the daemon launched (label equals a known executionId and the entry holds a `rexRef`) count toward worker slots and reserved memory. Other blocks (shells, dev servers, a person's own agents) are not workers. They are already covered by machine memory readings.

## Consequences

Admission is unchanged. Phase 3 emits nothing for unknown blocks.
