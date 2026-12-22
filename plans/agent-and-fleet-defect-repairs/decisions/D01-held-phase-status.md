# Held phases have their own step status

## Context
A plan with phases on hold can't finish its Run, because the held phases' Briefs still count as open.

## Decision
Add `held` to the Run step statuses. A held step and its Briefs do not block Run completion. Launching a held Brief is refused until the hold is lifted. In a planning folder, a Brief is held by a line `Held: <reason>` near its top.

## Rationale
The step status is stored as text, so this needs no migration. Canceling a phase would lose the intent to return to it.

## Alternatives considered
Moving held phases to another Plan by hand, which breaks the links to the original plan.

## Consequences
Finalize lists held phases, so they stay visible after the Run completes.
