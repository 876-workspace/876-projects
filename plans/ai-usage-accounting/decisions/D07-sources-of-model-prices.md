# Sources of model prices

## Context

The catalog reads models.dev and OpenRouter. Neither has a price for one-hour cache writes.

## Decision

- models.dev stays the source of input, output, cache read, five-minute write and context tiers.
- The LiteLLM price file adds two rates: one-hour cache write, and web search per request. It fills only these.
- When an Anthropic model has no one-hour price in the file, it is 2 times the input price of the same tier. The row says that it was derived.
- When another provider's model has no one-hour price, the write price is used.
- Prices keep their dates. A correction creates a new row and does not change past amounts, except for the first fill of the new rates, which applies to existing rows because they were unknown before.

## Rationale

The file has the one-hour price for all 26 Anthropic models, is public and may be used under the MIT licence.

## Alternatives considered

- **Only the multiplier.** It breaks silently when a model has another ratio.
- **Replace models.dev.** Two sources for one price can disagree, and nothing is wrong with it.

## Consequences

Old one-hour writes can be priced correctly after a re-read.
