# Projects adoption starts after Console, not after Invoice

## Context

PROJ-902 and Decision D16 of `plans/my-work-and-inbox` order the rollout as Console (CON-147), then Invoice (INV-548), then Projects. CON-147 is done. INV-548 is To do and has not started.

## Decision

PROJ-902 depends only on CON-147. The dependency on INV-548 is removed in 876 Projects.

## Rationale

Projects copies the layer from Console, not from Invoice. Nothing Invoice would change is an input to this plan. Waiting would also hold back every My Work UI phase.

## Alternatives considered

Wait for Invoice so that Projects copies a layer proven in two apps. Rejected: the Console layer is already deployed and used on every Console page.

## Consequences

If Invoice adoption changes the layer, those changes reach Projects through a later sync (D03). D16 of `plans/my-work-and-inbox` is updated to the new order: Console, then Projects, then the My Work UI phases; Invoice runs independently.
