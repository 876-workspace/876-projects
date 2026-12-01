# Worker routing for this delivery

## Context

The fleet rules put Codex Sol first. On 2026-12-01 Codex was out of quota (a Phase 1 launch stopped at once with "out of quota").

## Decision

The owner said on 2026-12-01: "Use claude 3 sonnet high and agys. Codex is out." Phases 2 to 7 go to `claude3-sonnet-high`, or to an agy Gemini Neon profile (`agy1-neon`, `agy2-neon`, `agy3-neon`, xhigh variants) when one has quota. Phase 1 was already running on `claude3-sonnet-medium` when the owner gave this instruction and finished there. Phase 8 (documentation) goes to agy Hydrogen or Neon. Workers launch through `eight76 delegate --brief`, in `/root/wt/projects-design-system`, one at a time because the host is short of memory. The orchestrator reviews each phase's full diff and commits it.

## Consequences

The delivery is sequential. A Gemini worker gets the whole phase and is asked for an interrupted report if its quota runs out partway.
