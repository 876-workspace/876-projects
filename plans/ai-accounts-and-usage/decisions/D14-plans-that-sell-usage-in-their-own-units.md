# Plans that sell usage in their own units

## Context

A Vercel pass counts dollars of list price times a factor, GLM counts credits, and Copilot counts AI credits. OpenCode and MiniMax answer only with percentages.

## Decision

- Show the unit that the provider reports, and a percentage beside it.
- Never turn credits or a percentage into dollars.
- For Token Pass, the dollars are the pass's own allowance. The label is "of your pass", so that nobody reads it as a charge.

## Rationale

A converted figure would look exact and be wrong.

## Alternatives considered

- **Percentages only.** People asked to see the dollars of the pass.

## Consequences

Two accounts can be compared by percentage only.
